/**
 * The pure half of sending a note out (lib/documents.ts does the rest):
 *  - Markdown → a Google Docs batchUpdate (headings, lists, checklists,
 *    bold, italic, web links);
 *  - the gate every Google Docs/Drive request passes (googleDocsRequestProblem):
 *    only the few calls that make a doc in Athena's folder, fill it, or trash
 *    it again, and only for files Athena made.
 * A source that writes through MCP keeps its own gate in its folder (Notion's: sources/notion/rules.ts).
 * No I/O, so it's all unit-tested (documents-rules.test.ts).
 */

// ---------- Markdown → Google Docs ----------

export type DocsRequest = Record<string, unknown>;

interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  url?: string;
}

type Block =
  | { kind: "heading"; level: 1 | 2 | 3; spans: Span[] }
  | { kind: "bullet" | "number" | "check"; spans: Span[] }
  | { kind: "para"; spans: Span[] };

/** **bold**, *italic* or _italic_, `code`, [label](https://…). An athena:// link keeps its label and loses the link: it means nothing outside Athena. */
export function inlineSpans(text: string): Span[] {
  const spans: Span[] = [];
  const re = /(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)|(\b_([^_\n]+)_\b)|(`([^`\n]+)`)|(\[((?:\\.|[^\]\\\n])*)\]\(([^)\s]+)(?:\s+"[^"]*")?\))/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) spans.push({ text: text.slice(last, m.index) });
    if (m[2]) spans.push({ text: m[2], bold: true });
    else if (m[4]) spans.push({ text: m[4], italic: true });
    else if (m[6]) spans.push({ text: m[6], italic: true });
    else if (m[8]) spans.push({ text: m[8], code: true });
    else if (m[9]) {
      const label = m[10].replace(/\\(.)/g, "$1").replace(/^@/, "");
      const url = m[11];
      spans.push(/^https?:\/\//i.test(url) ? { text: label, url } : { text: label });
    }
    last = m.index! + m[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  return spans.filter((s) => s.text.length);
}

export function markdownBlocks(md: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of md.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      // Blank lines and rules separate blocks; Docs spaces paragraphs itself.
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push({ kind: "heading", level: Math.min(h[1].length, 3) as 1 | 2 | 3, spans: inlineSpans(h[2]) });
      continue;
    }
    const check = /^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/.exec(line);
    if (check) {
      blocks.push({ kind: "check", spans: inlineSpans(check[2] || " ") });
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({ kind: "bullet", spans: inlineSpans(bullet[1]) });
      continue;
    }
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (num) {
      blocks.push({ kind: "number", spans: inlineSpans(num[1]) });
      continue;
    }
    blocks.push({ kind: "para", spans: inlineSpans(line.replace(/^>\s?/, "")) });
  }
  return blocks;
}

const PRESET = { bullet: "BULLET_DISC_CIRCLE_SQUARE", number: "NUMBERED_DECIMAL_ALPHA_ROMAN", check: "BULLET_CHECKBOX" } as const;

/**
 * The batchUpdate that writes `md` into an empty document: one insertText at
 * index 1, then paragraph and text styles over the ranges it made. Indexes
 * are UTF-16 code units, as JavaScript counts them.
 */
export function markdownToDocsRequests(md: string, opts: { at?: number } = {}): DocsRequest[] {
  const start = opts.at ?? 1;
  const blocks = markdownBlocks(md);
  if (!blocks.length) return [];
  let text = "";
  const styles: DocsRequest[] = [];
  const lists: Array<{ kind: keyof typeof PRESET; from: number; to: number }> = [];
  for (const b of blocks) {
    const from = start + text.length;
    for (const s of b.spans) {
      const at = start + text.length;
      text += s.text;
      const range = { startIndex: at, endIndex: at + s.text.length };
      const style: Record<string, unknown> = {};
      if (s.bold) style.bold = true;
      if (s.italic) style.italic = true;
      if (s.code) style.weightedFontFamily = { fontFamily: "Roboto Mono" };
      if (s.url) style.link = { url: s.url };
      const fields = Object.keys(style);
      if (fields.length) styles.push({ updateTextStyle: { range, textStyle: style, fields: fields.join(",") } });
    }
    text += "\n";
    const to = start + text.length;
    if (b.kind === "heading") {
      styles.push({ updateParagraphStyle: { range: { startIndex: from, endIndex: to }, paragraphStyle: { namedStyleType: `HEADING_${b.level}` }, fields: "namedStyleType" } });
    } else if (b.kind !== "para") {
      // Neighbouring items of the same kind make one list.
      const prev = lists[lists.length - 1];
      if (prev && prev.kind === b.kind && prev.to === from) prev.to = to;
      else lists.push({ kind: b.kind, from, to });
    }
  }
  return [
    { insertText: { location: { index: start }, text } },
    ...styles,
    ...lists.map((l) => ({ createParagraphBullets: { range: { startIndex: l.from, endIndex: l.to }, bulletPreset: PRESET[l.kind] } })),
  ];
}

// ---------- Google: what may be asked of Drive and Docs ----------

export const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
export const DOCS_API_URL = "https://docs.googleapis.com/v1/documents";
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
export const DOC_MIME = "application/vnd.google-apps.document";
/** The folder Athena makes in the owner's Drive and puts every doc in. */
export const ATHENA_FOLDER = "Athena";

const DOC_REQUEST_TYPES = new Set(["insertText", "updateParagraphStyle", "updateTextStyle", "createParagraphBullets", "deleteParagraphBullets", "deleteContentRange"]);
/** Google's file ids: letters, digits, - and _. */
const FILE_ID = /^[A-Za-z0-9_-]{10,200}$/;

export interface GoogleDocsRequest {
  method: "GET" | "POST" | "PATCH";
  url: string;
  body?: unknown;
}

/** An object with only these keys (each may be missing). */
export const keysIn = (o: unknown, allowed: string[]) => !!o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k));

/**
 * Null when this request is one Athena may make, else why not. `owned` is
 * every file id Athena made (its folder and its docs): only those can be
 * filled, read back or trashed. drive.file already stops Google showing
 * Athena anything else; this makes sure the code never asks.
 */
export function googleDocsRequestProblem(req: GoogleDocsRequest, owned: ReadonlySet<string>): string | null {
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return "not a URL";
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return "not Google's API";
  const here = `${url.origin}${url.pathname}`;
  // Query parameters: a folder lookup's q and fields, otherwise only which fields come back.
  const params = [...url.searchParams.keys()];
  const listing = req.method === "GET" && here === DRIVE_FILES_URL;
  if (!params.every((k) => k === "fields" || (listing && (k === "q" || k === "pageSize")))) return "not a request Athena makes";
  // Find Athena's folder (drive.file lists only what Athena made).
  if (req.method === "GET" && here === DRIVE_FILES_URL) {
    const query = url.searchParams.get("q") ?? "";
    return query.includes(`mimeType='${FOLDER_MIME}'`) && query.includes(`name='${ATHENA_FOLDER}'`) ? null : "only Athena's folder can be looked up";
  }
  // Make the folder, or a doc inside a folder Athena made.
  if (req.method === "POST" && here === DRIVE_FILES_URL) {
    const b = req.body as { name?: unknown; mimeType?: unknown; parents?: unknown } | undefined;
    if (!keysIn(b, ["name", "mimeType", "parents"]) || typeof b!.name !== "string") return "a new file has a name, a type and a folder, nothing else";
    if (b!.mimeType === FOLDER_MIME) return b!.name === ATHENA_FOLDER && b!.parents === undefined ? null : "the only folder is Athena's";
    if (b!.mimeType !== DOC_MIME) return "only Google Docs are made";
    const parents = b!.parents;
    return Array.isArray(parents) && parents.length === 1 && typeof parents[0] === "string" && owned.has(parents[0]) ? null : "a doc goes in Athena's folder";
  }
  const doc = /^https:\/\/docs\.googleapis\.com\/v1\/documents\/([^/:]+)(:batchUpdate)?$/.exec(here);
  if (doc) {
    const [, id, batch] = doc;
    if (!FILE_ID.test(id) || !owned.has(id)) return "not a doc Athena made";
    if (!batch) return req.method === "GET" ? null : "not a doc request";
    if (req.method !== "POST") return "not a doc request";
    const b = req.body as { requests?: unknown } | undefined;
    if (!keysIn(b, ["requests"]) || !Array.isArray(b!.requests) || !b!.requests.length) return "an update is a list of changes";
    for (const r of b!.requests) {
      if (!r || typeof r !== "object" || Object.keys(r).length !== 1 || !DOC_REQUEST_TYPES.has(Object.keys(r)[0])) return "only text and formatting change";
    }
    return null;
  }
  // Trash (Undo), take back out of the trash, or rename: on a file Athena made.
  const file = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^/]+)$/.exec(here);
  if (file && req.method === "PATCH") {
    if (!FILE_ID.test(file[1]) || !owned.has(file[1])) return "not a file Athena made";
    // One field at a time: trashed (Undo, or back again) or name (sent again with a new title).
    const b = req.body as { trashed?: unknown; name?: unknown } | undefined;
    if (!b || typeof b !== "object" || Object.keys(b).length !== 1) return "only the name or trashed can change";
    if ("trashed" in b) return typeof b.trashed === "boolean" ? null : "only the name or trashed can change";
    return typeof b.name === "string" && b.name.length <= 200 ? null : "only the name or trashed can change";
  }
  return "Athena doesn't make that request to Google";
}

/** A doc's own link, only when it's docs.google.com/document/d/<id>/…: anything else a reply says isn't shown. */
export function docsLink(url: unknown, id: string): string {
  if (typeof url === "string") {
    const m = /^https:\/\/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)(?:\/[^\s?#]*)?(?:\?[^\s#]*)?$/.exec(url);
    if (m && m[1] === id) return url;
  }
  return `https://docs.google.com/document/d/${id}/edit`;
}
