/**
 * Notes from another app's export (Obsidian, Apple Notes, Notion): what the formats share. Each source reads its own
 * files on the device (sources/<id>/notes.ts) into ImportedNote, a Markdown note with its folder path and tags, and
 * the app sends them in batches to `/api/import/:source` as the part "notes" (netlify/lib/notes-import.ts).
 *
 * A link from one note to another in the same export is written as `[label](athena-import:<key>)`. The first pass
 * writes it as the label alone; once every note is in, the part "links" turns each into a link to the note it became
 * (`athena://note/<id>`), on notes nobody has changed since. A link to a note the export doesn't have stays a label.
 *
 * A picture or file on a note, when the owner brings them, goes to the note's Files after the note is made (the app
 * uploads it through /api/files). Where the note showed it, the body has `![name](athena-import-file:<path>)`: nothing
 * in the first pass, and in the links pass a line naming it, for those that came over.
 *
 * Pure: no I/O, shared by the app and the server.
 */
import { ImportInputError } from "./capabilities/importer";
import { MAX_FOLDER_DEPTH, MAX_FOLDER_NAME } from "./note-folder-rules";

export interface ImportedNote {
  /** Stable within the export, so the same note in a newer export is the same note: its path, or Notion's page id. */
  key: string;
  title: string;
  /** Markdown. Links to other notes in the export use IMPORT_SCHEME. */
  body: string;
  /** Folder names from the top, at most MAX_FOLDER_DEPTH. */
  folder: string[];
  tags: string[];
  /** When it was written, as an ISO time, when the export says. */
  created?: string;
  /** Archived in the app it came from (Google Keep): it goes straight to Archived. */
  archived?: true;
  /** Its pictures and files: paths of files in the export, of a kind Athena keeps (keepable). Not sent with the note. */
  files?: string[];
}

/** What one file in an export says, as the device read it. */
export interface ExportFile {
  /** Its path inside the export, with "/" between folders. */
  path: string;
  text: string;
  /** Its last change, from the zip or the file system, as an ISO time. */
  modified?: string;
  /** Its bytes, read when they're needed (a picture brought to a note's Files). */
  open?: () => Promise<Blob>;
}

/** What the device found in an export, and what it left out, by reason. */
export interface NotesParse {
  notes: ImportedNote[];
  /** Folder paths among the notes. */
  folders: number;
  /** Different tags among the notes. */
  tags: number;
  /** Different pictures and files on notes that can come over to their Files. */
  files: number;
  left: NotesLeft;
  /** A picture's or file's bytes, by the path a note's `files` gives; null when the export can't give them. */
  open: (path: string) => Promise<Blob> | null;
}

export interface NotesLeft {
  /** Pictures and other files that stay behind whatever the owner chooses: a kind Athena doesn't keep, on no note, or missing. */
  attachments: number;
  /** Notion's database tables (their pages come over). */
  databases: number;
  /** Files with nothing in them. */
  empty: number;
  /** Notes longer than MAX_NOTE_CHARS: the start comes over. */
  cut: number;
  /** Notes in folders deeper than Athena keeps: they go in the deepest folder there is. */
  deep: number;
  /** Notes in the app's trash. */
  trashed: number;
  /** Encrypted text in notes, which the export can't open. */
  locked: number;
}

export const noneLeft = (): NotesLeft => ({ attachments: 0, databases: 0, empty: 0, cut: 0, deep: 0, trashed: 0, locked: 0 });

/** The most a note's body holds, in characters. */
export const MAX_NOTE_CHARS = 200_000;
/** Per request: this many notes, and this many characters in all (the route takes 1 MB). */
export const MAX_NOTES_PER_REQUEST = 100;
export const MAX_REQUEST_CHARS = 600_000;
const MAX_KEY = 1_000;
const MAX_TITLE = 300;
const MAX_TAGS = 50;
const MAX_TAG = 100;

export const IMPORT_SCHEME = "athena-import:";

// ---------- Reading an export on the device ----------

/** Markdown's own escapes for a link's label. */
const label = (s: string) => s.replace(/([\\[\]])/g, "\\$1");

/** A link to another note in the export. */
export const importLink = (text: string, key: string): string => `[${label(text)}](${IMPORT_SCHEME}${encodeURIComponent(key)})`;

const IMPORT_LINK = /\[((?:\\.|[^\]\\])*)\]\(athena-import:([^)\s]+)\)/g;

export const FILE_SCHEME = "athena-import-file:";
/** Where a note showed a picture or file from the export. */
export const importFile = (name: string, path: string): string => `![${label(name)}](${FILE_SCHEME}${encodeURIComponent(path)})`;
const IMPORT_FILE = /!\[((?:\\.|[^\]\\])*)\]\(athena-import-file:([^)\s]+)\)/g;

/** The pictures and files a body shows, by path. */
export function importFileKeys(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(IMPORT_FILE)) {
    try {
      out.add(decodeURIComponent(m[2]));
    } catch {
      // A broken escape is no file.
    }
  }
  return [...out];
}

/** The keys a body links to. */
export function importLinkKeys(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(IMPORT_LINK)) {
    try {
      out.add(decodeURIComponent(m[2]));
    } catch {
      // A broken escape is no link.
    }
  }
  return [...out];
}

/**
 * The body with each import link made a link to the note it became, or its label when there's none, and each picture
 * or file a line naming it when it came over to the note's Files (`came`), or nothing when it didn't.
 */
export function renderLinks(body: string, noteFor: (key: string) => string | null | undefined, came: (path: string) => boolean = () => false): string {
  const withFiles = body.replace(IMPORT_FILE, (_, text: string, raw: string) => {
    let kept = false;
    try {
      kept = came(decodeURIComponent(raw));
    } catch {
      kept = false;
    }
    let path = "";
    try {
      path = decodeURIComponent(raw);
    } catch {
      path = "";
    }
    // Named as it is in Files, so it can be found there.
    const name = (path ? filesName(path) : text.replace(/\\([\\[\]])/g, "$1")).trim().replace(/([\\*_[\]])/g, "\\$1");
    return kept && name ? `*${name}, in Files*` : "";
  });
  return withFiles.replace(IMPORT_LINK, (_, text: string, raw: string) => {
    let id: string | null | undefined = null;
    try {
      id = noteFor(decodeURIComponent(raw));
    } catch {
      id = null;
    }
    return id ? `[${text}](athena://note/${id})` : text.replace(/\\([\\[\]])/g, "$1");
  });
}

/** A folder's name as Athena takes it: no "/" or "›", one line, at most MAX_FOLDER_NAME. */
export function folderName(raw: string): string {
  const name = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[/›]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FOLDER_NAME)
    .trim();
  return name || "Untitled";
}

/** A folder path cut to the depth Athena keeps, and whether it was cut. */
export function clampFolder(parts: string[]): { folder: string[]; deep: boolean } {
  const folder = parts.map(folderName);
  return { folder: folder.slice(0, MAX_FOLDER_DEPTH), deep: folder.length > MAX_FOLDER_DEPTH };
}

/** A tag as Athena keeps it: no leading #, no spaces, nested with "/". Empty when it isn't one. */
export function cleanTag(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .replace(/\/{2,}/g, "/")
    .replace(/^\/|\/$/g, "")
    .slice(0, MAX_TAG);
}

/** Tags written in the text (#idea, #work/clients), outside code. A tag needs a letter: #1 is a number. */
export function inlineTags(body: string): string[] {
  const out = new Set<string>();
  const prose = body.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, " ");
  for (const m of prose.matchAll(/(^|[\s(])#([\p{L}\p{N}_/-]+)/gu)) {
    const tag = cleanTag(m[2]);
    if (tag && /\p{L}/u.test(tag)) out.add(tag);
  }
  return [...out];
}

/** Unique tags, keeping the first spelling of each (any case). */
export function uniqueTags(tags: string[]): string[] {
  const seen = new Map<string, string>();
  for (const t of tags.map(cleanTag)) if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  return [...seen.values()].slice(0, MAX_TAGS);
}

type Front = Record<string, string | string[]>;

const unquote = (s: string) => {
  const t = s.trim();
  return (t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) ? t.slice(1, -1) : t;
};

/**
 * YAML front matter, the part notes use: `key: value`, `key: [a, b]` and a key followed by `- item` lines. Anything
 * else is kept as text. No front matter: an empty object and the text as it was.
 */
export function splitFrontMatter(text: string): { data: Front; body: string } {
  const src = text.replace(/^\uFEFF/, "");
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { data: {}, body: src };
  const data: Front = {};
  let list: string | null = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && list) {
      (data[list] as string[]).push(unquote(item[1]));
      continue;
    }
    const kv = /^([A-Za-z0-9_ -]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].trim().toLowerCase();
    const value = kv[2].trim();
    list = null;
    if (!value) {
      data[key] = [];
      list = key;
    } else if (value.startsWith("[") && value.endsWith("]")) data[key] = value.slice(1, -1).split(",").map(unquote).filter(Boolean);
    else data[key] = unquote(value);
  }
  return { data, body: src.slice(m[0].length) };
}

/** A front matter value as a list: "a, b", "a b" for tags, or a list. */
export function frontList(v: string | string[] | undefined, splitSpaces = false): string[] {
  if (v === undefined) return [];
  if (Array.isArray(v)) return v;
  return v.split(splitSpaces ? /[,\s]+/ : /,/).map((s) => s.trim()).filter(Boolean);
}

/** A time an export wrote, as ISO, or undefined. Anything after `now` is no time at all. */
export function isoTime(v: unknown, now = new Date()): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const d = new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? `${v.trim()}T12:00:00Z` : v);
  const t = d.getTime();
  if (!Number.isFinite(t) || t < Date.UTC(1990, 0, 1) || t > now.getTime() + 86_400_000) return undefined;
  return d.toISOString();
}

/** A file's name without its folder or extension. */
export const baseName = (path: string) => (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "");

/** A note's body cut to MAX_NOTE_CHARS, and whether it was. */
export function cutBody(body: string): { body: string; cut: boolean } {
  if (body.length <= MAX_NOTE_CHARS) return { body, cut: false };
  return { body: `${body.slice(0, MAX_NOTE_CHARS).trimEnd()}\n\n*The rest of this note was too long to import.*\n`, cut: true };
}

/** Lines ending CRLF or CR as LF, and runs of blank lines as one. */
export const tidyBody = (s: string) => s.replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();

/** What a parse found, counted, each note's key made unique (a second "a" is "a#2"). */
export function summarise(found: ImportedNote[], left: NotesLeft, from: ExportFile[] = []): NotesParse {
  const openers = new Map(from.filter((f) => f.open).map((f) => [f.path, f.open!] as const));
  const open = (path: string) => openers.get(path)?.() ?? null;
  const seen = new Map<string, number>();
  const notes = found.map((n) => {
    const k = (seen.get(n.key) ?? 0) + 1;
    seen.set(n.key, k);
    return k === 1 ? n : { ...n, key: `${n.key}#${k}` };
  });
  const folders = new Set<string>();
  for (const n of notes) for (let i = 1; i <= n.folder.length; i++) folders.add(n.folder.slice(0, i).join("/").toLowerCase());
  const tags = new Set(notes.flatMap((n) => n.tags.map((t) => t.toLowerCase())));
  const files = new Set(notes.flatMap((n) => n.files ?? []));
  return { notes, folders: folders.size, tags: tags.size, files: files.size, left, open };
}

/** Requests of whole notes, each under MAX_NOTES_PER_REQUEST and MAX_REQUEST_CHARS. */
export function batchNotes<N extends Pick<ImportedNote, "key" | "title" | "body">>(notes: N[], max = MAX_NOTES_PER_REQUEST, chars = MAX_REQUEST_CHARS): N[][] {
  const out: N[][] = [];
  let cur: N[] = [];
  let size = 0;
  for (const n of notes) {
    const s = n.body.length + n.title.length + n.key.length + 200;
    if (cur.length && (cur.length >= max || size + s > chars)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(n);
    size += s;
  }
  if (cur.length) out.push(cur);
  return out;
}

// ---------- The server's check of what the device sent ----------

const fail = (m: string) => new ImportInputError(m);

function str(v: unknown, field: string, max: number, required = true): string {
  if (typeof v !== "string") {
    if (!required && v === undefined) return "";
    throw fail(`notes: ${field} is text`);
  }
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  if (s.length > max) throw fail(`notes: ${field} is ${max.toLocaleString("en-GB")} characters at most`);
  return s;
}

function keysOf(raw: unknown): unknown[] {
  if (!Array.isArray(raw) || !raw.length) throw fail("notes: send at least one note");
  if (raw.length > MAX_NOTES_PER_REQUEST) throw fail(`notes: at most ${MAX_NOTES_PER_REQUEST} per request`);
  return raw;
}

/** A batch of notes as the device sent them, checked: real keys once each, sensible sizes, folders Athena can keep. */
export function readNotes(raw: unknown, now = new Date()): ImportedNote[] {
  const seen = new Set<string>();
  return keysOf(raw).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const key = str(o.key, "key", MAX_KEY).trim();
    if (!key) throw fail("notes: each needs a key");
    if (seen.has(key)) throw fail("notes: a key is in this request twice");
    seen.add(key);
    const title = str(o.title, "title", MAX_TITLE).replace(/\s+/g, " ").trim() || "Untitled";
    const body = str(o.body, "body", MAX_NOTE_CHARS + 200, false);
    if (o.folder !== undefined && !Array.isArray(o.folder)) throw fail("notes: folder is a list of names");
    const folder = ((o.folder as unknown[]) ?? []).map((f) => folderName(str(f, "folder", 500)));
    if (folder.length > MAX_FOLDER_DEPTH) throw fail(`notes: folders go ${MAX_FOLDER_DEPTH} deep at most`);
    if (o.tags !== undefined && !Array.isArray(o.tags)) throw fail("notes: tags is a list");
    const tags = uniqueTags(((o.tags as unknown[]) ?? []).map((t) => str(t, "tag", 500)));
    const created = o.created === undefined ? undefined : isoTime(o.created, now);
    if (o.archived !== undefined && typeof o.archived !== "boolean") throw fail("notes: archived is true or false");
    return { key, title, body, folder, tags, ...(created ? { created } : {}), ...(o.archived === true ? { archived: true as const } : {}) };
  });
}

/** A links batch: each note's key and the body it was sent with, links and all. */
/** A links batch: each note's key, the body it was sent with, and the pictures and files of it that came over. */
export function readLinked(raw: unknown): Array<{ key: string; body: string; files: string[] }> {
  const seen = new Set<string>();
  return keysOf(raw).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const key = str(o.key, "key", MAX_KEY).trim();
    if (!key || seen.has(key)) throw fail("notes: each needs a key, once");
    seen.add(key);
    if (o.files !== undefined && (!Array.isArray(o.files) || o.files.length > 500)) throw fail("notes: files is a list of paths");
    const files = ((o.files as unknown[]) ?? []).map((f) => str(f, "file", MAX_KEY));
    return { key, body: str(o.body, "body", MAX_NOTE_CHARS + 200, false), files };
  });
}

// ---------- Paths inside an export ----------

/** A path's folders and name, without empty parts, "." or "..": what the path names inside the export. */
export function normalPath(path: string): string {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

const dirOf = (path: string) => path.split("/").slice(0, -1).join("/");
const strip = (path: string) => path.replace(/\.(md|markdown|txt)$/i, "");

/**
 * The folder an export lives in, to leave off every path: a zip of a folder, or a folder chosen whole, has it at the
 * top. While everything is inside one folder and nothing sits beside it, that folder is the wrapper.
 */
export function exportRoot(paths: string[]): string {
  let root = "";
  for (;;) {
    const inside = paths.map((p) => (root ? p.slice(root.length + 1) : p));
    const tops = new Set(inside.map((p) => p.split("/")[0]));
    if (tops.size !== 1 || inside.some((p) => !p.includes("/"))) return root;
    root = root ? `${root}/${[...tops][0]}` : [...tops][0];
  }
}

/** What a Mac adds to a zip or a folder: resource forks and Finder's notes on a folder. */
const macJunk = (path: string) => path.split("/").some((p) => p === "__MACOSX" || p === ".DS_Store" || p.startsWith("._"));

/** Paths with the export's root left off, and without what a Mac adds. */
export function underRoot<F extends { path: string }>(files: F[]): F[] {
  const all = files.map((f) => ({ ...f, path: normalPath(f.path) })).filter((f) => f.path && !macJunk(f.path));
  const root = exportRoot(all.map((f) => f.path));
  return root ? all.map((f) => ({ ...f, path: f.path.slice(root.length + 1) })) : all;
}

/** Finds the note a link means, the way note apps do: by its path, from the linking note's folder, or by its name. */
export class NoteIndex {
  private byPath = new Map<string, string>();
  private byName = new Map<string, string[]>();

  constructor(notePaths: string[]) {
    for (const p of notePaths) {
      this.byPath.set(strip(p).toLowerCase(), p);
      const name = strip(p.split("/").pop() ?? p).toLowerCase();
      (this.byName.get(name) ?? this.byName.set(name, []).get(name)!).push(p);
    }
  }

  /** The note's path, or null. `from` is the linking note's path. */
  find(target: string, from: string): string | null {
    const raw = target.trim().replace(/\\/g, "/");
    const t = normalPath(raw);
    if (!t) return null;
    const want = strip(t).toLowerCase();
    const near = normalPath(`${dirOf(from)}/${raw}`);
    const hit = this.byPath.get(strip(near).toLowerCase()) ?? this.byPath.get(want);
    if (hit) return hit;
    if (t.includes("/")) return null;
    const named = this.byName.get(want);
    if (!named?.length) return null;
    return named.find((p) => dirOf(p) === dirOf(from)) ?? [...named].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))[0];
  }
}

/** A file that's a picture or another attachment rather than a note. */
export const isAttachment = (path: string) => !/\.(md|markdown|txt|csv)$/i.test(path) && /\.[a-z0-9]{1,5}$/i.test(path);

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", heic: "image/heic", heif: "image/heif", pdf: "application/pdf" };
/** A picture or PDF: what a note's Files keeps (lib/files.ts FILE_TYPES; HEIC where this device can turn it into JPEG). */
export const keepable = (path: string) => !!mimeOf(path);
/**
 * The name a picture or file has in a note's Files: its file name, with a photo that isn't a PNG saved as JPEG, as the
 * app saves it (app/src/components/attachments.ts prepareFile).
 */
export function filesName(path: string): string {
  const name = path.split("/").pop() || "Picture";
  const type = mimeOf(name);
  return type.startsWith("image/") && type !== "image/png" ? name.replace(/\.[a-z0-9]+$/i, ".jpg") : name;
}

/** A picture's or PDF's type, by its extension; empty for anything else. */
export function mimeOf(path: string): string {
  return MIME[/\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ""] ?? "";
}

/** A Markdown link's address, decoded as far as it can be. */
function decoded(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/**
 * Markdown links and pictures in a body: a link to another note in the export becomes an import link, one to a file is
 * what `attachment` makes of it (a file token, or nothing), and anything on the web stays as it is.
 */
export function rewriteMarkdownLinks(body: string, o: { from: string; note: (href: string) => string | null; attachment: (path: string, name: string) => string }): string {
  return body.replace(/(!?)\[((?:\\.|[^\]\\])*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (all, bang: string, text: string, href: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) return all;
    const path = decoded(href.split("#")[0]);
    const key = /\.(md|markdown|txt)$/i.test(path) ? o.note(path) : null;
    if (key) return importLink(text.replace(/\\([\\[\]])/g, "$1") || baseName(path), key);
    if (bang || isAttachment(path)) return o.attachment(path, text.replace(/\\([\\[\]])/g, "$1").trim() || (path.split("/").pop() ?? path));
    return text;
  });
}

/** The body without a first heading that only repeats the title. */
export function dropTitleHeading(body: string, title: string): string {
  const m = /^\s*#{1,2}\s+(.+?)\s*#*\s*(?:\n|$)/.exec(body);
  return m && m[1].trim().toLowerCase() === title.trim().toLowerCase() ? body.slice(m[0].length) : body;
}

/**
 * The pictures and files in an export, and which notes show them. A note's link to one finds the file (by its path,
 * from the note's folder, or by its name); one Athena keeps is the note's to bring, and anything else stays behind,
 * each counted once whether it's a file in the export, a link to one, or both.
 */
export class Attachments {
  private byPath = new Map<string, string>();
  private byName = new Map<string, string>();
  private used = new Set<string>();
  private missing = new Set<string>();

  constructor(paths: string[]) {
    for (const p of paths) {
      this.byPath.set(p.toLowerCase(), p);
      const name = (p.split("/").pop() ?? p).toLowerCase();
      if (!this.byName.has(name)) this.byName.set(name, p);
    }
  }

  /** The file a note at `from` means by `href`, or null when the export hasn't got it. */
  find(href: string, from: string): string | null {
    const near = normalPath(`${dirOf(from)}/${href}`).toLowerCase();
    return this.byPath.get(near) ?? this.byPath.get(normalPath(href).toLowerCase()) ?? this.byName.get((href.split("/").pop() ?? href).toLowerCase()) ?? null;
  }

  /**
   * A note at `from` shows `href`: the file's token, added to `files`, when it's one Athena keeps; otherwise nothing,
   * and it's counted as staying behind.
   */
  take(href: string, name: string, from: string, files: Set<string>): string {
    const path = this.find(href, from);
    if (!path) {
      this.missing.add(normalPath(`${dirOf(from)}/${href}`).toLowerCase());
      return "";
    }
    if (!keepable(path)) return "";
    this.used.add(path);
    files.add(path);
    return importFile(name, path);
  }

  /** A file that's a note's without a link in its text (a note's own attachments folder): added to `files` when kept. */
  attach(path: string, files: Set<string>): void {
    if (!keepable(path) || !this.byPath.has(path.toLowerCase())) return;
    this.used.add(path);
    files.add(path);
  }

  /** What stays behind whatever the owner chooses: files no note brings, and links to files the export hasn't got. */
  get behind(): number {
    let n = this.missing.size;
    for (const p of this.byPath.values()) if (!this.used.has(p)) n++;
    return n;
  }
}
