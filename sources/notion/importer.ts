// Notion's "Markdown & CSV" export, read on the device: each page a note, the pages it sits under as folders, links
// between pages as links between the notes. Notion puts each page's id on its file and folder names; those come off, and
// the id is the note's key, so a newer export of the same page is the same note. A database's pages come over, each
// with its properties as a list at the top and its tags as tags; the table itself, as a CSV, stays behind.
import {
  Attachments,
  NoteIndex,
  clampFolder,
  cleanTag,
  cutBody,
  isAttachment,
  isoTime,
  noneLeft,
  rewriteMarkdownLinks,
  summarise,
  tidyBody,
  underRoot,
  uniqueTags,
  type ExportFile,
  type ImportedNote,
  type NotesParse,
} from "#lib/notes-import";

const ID = /(?:^|\s)([0-9a-f]{32})$/i;
/** A file or folder's name without Notion's id or extension. */
export const notionName = (part: string) => part.replace(/\.(md|csv)$/i, "").replace(/\s+[0-9a-f]{32}$/i, "").trim() || "Untitled";
/** The page id on a file's name, if it has one. */
export const notionId = (path: string) => ID.exec((path.split("/").pop() ?? "").replace(/\.(md|csv)$/i, ""))?.[1]?.toLowerCase() ?? null;

/** How sure a file is a Notion export. */
export function sniffNotion(name: string, head: string): number {
  if (/[0-9a-f]{32}\.(md|csv)/i.test(head) || /notion/i.test(name)) return 0.9;
  return /^Export-[0-9a-f-]{8,}/i.test(name) ? 0.8 : 0;
}

/** Properties that are a page's tags. */
const TAG_PROPS = /^(tags?|labels?|categor(y|ies)|topics?|keywords?)$/i;
const CREATED_PROPS = /^(created( time| at| on)?|date created)$/i;

/** A database page's properties: the "Key: value" lines Notion writes under the title, up to the first blank line. */
function properties(lines: string[]): { props: Array<[string, string]>; rest: string[] } {
  const props: Array<[string, string]> = [];
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  for (; i < lines.length; i++) {
    const m = /^([^:\n]{1,60}):\s(.*)$/.exec(lines[i]);
    if (!m) break;
    props.push([m[1].trim(), m[2].trim()]);
  }
  return { props, rest: lines.slice(i) };
}

export function parseNotion(files: ExportFile[], now = new Date()): NotesParse {
  const all = underRoot(files);
  const left = noneLeft();
  const behind = new Attachments(all.filter((f) => isAttachment(f.path)).map((f) => f.path));
  // A database is a CSV, and its pages are in the folder of the same name. Notion writes "_all.csv" beside a filtered view.
  const databases = new Set(all.filter((f) => /\.csv$/i.test(f.path) && !/_all\.csv$/i.test(f.path)).map((f) => f.path.replace(/\.csv$/i, "").toLowerCase()));
  left.databases = databases.size;
  const notesIn = all.filter((f) => /\.md$/i.test(f.path));
  const pages = notesIn.filter((f) => f.text.replace(/^\uFEFF/, "").trim());
  left.empty = notesIn.length - pages.length;
  const index = new NoteIndex(pages.map((f) => f.path));
  const keyOf = (path: string) => notionId(path) ?? path;
  const byId = new Map(pages.map((f) => [notionId(f.path), f.path] as const).filter(([id]) => id));
  const notes: ImportedNote[] = [];
  for (const f of pages) {
    const own = new Set<string>();
    const lines = f.text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
    const heading = /^#\s+(.+)$/.exec(lines[0] ?? "");
    const title = heading?.[1].trim() || notionName(f.path.split("/").pop() ?? "");
    let rest = heading ? lines.slice(1) : lines;
    const parent = f.path.split("/").slice(0, -1).join("/").toLowerCase();
    let tags: string[] = [];
    let created: string | undefined;
    if (databases.has(parent)) {
      const p = properties(rest);
      if (p.props.length) {
        for (const [k, v] of p.props) {
          if (TAG_PROPS.test(k)) tags.push(...v.split(",").map(cleanTag));
          if (CREATED_PROPS.test(k)) created ??= isoTime(v, now);
        }
        const after = p.rest.findIndex((l) => l.trim());
        rest = [...p.props.map(([k, v]) => `- **${k}:** ${v}`), "", ...(after < 0 ? [] : p.rest.slice(after))];
      }
    }
    const body = rewriteMarkdownLinks(rest.join("\n"), {
      from: f.path,
      note: (href) => {
        const id = notionId(href);
        const hit = (id && byId.get(id)) || index.find(href, f.path);
        return hit ? keyOf(hit) : null;
      },
      attachment: (href, name) => behind.take(href, name, f.path, own),
    });
    const cut = cutBody(tidyBody(body));
    if (cut.cut) left.cut++;
    const where = clampFolder(f.path.split("/").slice(0, -1).map(notionName));
    if (where.deep) left.deep++;
    tags = uniqueTags(tags);
    created ??= isoTime(f.modified, now);
    notes.push({ key: keyOf(f.path), title, body: cut.body, folder: where.folder, tags, ...(created ? { created } : {}), ...(own.size ? { files: [...own] } : {}) });
  }
  left.attachments = behind.behind;
  return summarise(notes, left, all);
}
