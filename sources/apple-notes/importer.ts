// Apple Notes, read on the device from either of the exports Apple makes: Markdown files from Notes on a Mac (File,
// then Export as, Markdown), or the plain text files in the copy of your iCloud data from Apple's Data and Privacy
// page. Each file is a note and its folders are folders. Notes' own default folder, "Notes", is no folder in Athena,
// and a folder that only holds one note of the same name (how a note with attachments is kept) is the note itself.
// Tags are the #tags in the text. Pictures and other attachments stay behind.
import {
  Attachments,
  NoteIndex,
  baseName,
  clampFolder,
  cutBody,
  dropTitleHeading,
  inlineTags,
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

const NOTE = /\.(md|markdown|txt)$/i;

/** How sure a file is from Apple Notes. */
export function sniffAppleNotes(name: string, head: string): number {
  if (/apple ?notes|icloud ?notes/i.test(name) || /iCloud Notes\//i.test(head)) return 0.9;
  return 0;
}

/** A name Notes gives a file when the note had no title of its own. */
const generic = (name: string) => /^(untitled|new note|note)( \d+)?$|^\d+$/i.test(name.trim());

/** A note's folders: without Notes' default folder, a wrapper folder named like the note, or an attachments folder. */
function foldersOf(path: string): string[] {
  const parts = path.split("/");
  const name = baseName(path).toLowerCase();
  const dirs = parts.slice(0, -1);
  if (dirs.length && dirs[dirs.length - 1].toLowerCase() === name) dirs.pop();
  if (dirs.length && /^notes$/i.test(dirs[0])) dirs.shift();
  return dirs.filter((d) => !/^attachments$/i.test(d));
}

export function parseAppleNotes(files: ExportFile[], now = new Date()): NotesParse {
  const all = underRoot(files).filter((f) => !f.path.split("/").some((p) => p.startsWith(".")));
  const left = noneLeft();
  const behind = new Attachments(all.filter((f) => isAttachment(f.path)).map((f) => f.path));
  const notesIn = all.filter((f) => NOTE.test(f.path));
  const pages = notesIn.filter((f) => f.text.replace(/^\uFEFF/, "").trim());
  left.empty = notesIn.length - pages.length;
  const index = new NoteIndex(pages.map((f) => f.path));
  const attachments = all.filter((f) => isAttachment(f.path)).map((f) => f.path);
  const notes: ImportedNote[] = [];
  for (const f of pages) {
    const own = new Set<string>();
    // A note kept in a folder of its own name (the iCloud copy) has its attachments in that folder.
    const dir = f.path.split("/").slice(0, -1);
    if (dir.length && dir[dir.length - 1].toLowerCase() === baseName(f.path).toLowerCase()) {
      const inside = `${dir.join("/")}/`.toLowerCase();
      for (const a of attachments) if (a.toLowerCase().startsWith(inside)) behind.attach(a, own);
    }
    const text = tidyBody(f.text.replace(/^\uFEFF/, ""));
    const first = text.split("\n")[0].replace(/^#+\s*/, "").trim();
    const named = baseName(f.path);
    const title = (generic(named) && first ? first : named).slice(0, 300);
    let body = dropTitleHeading(text, title);
    // A plain text note starts with its title, as a line of its own.
    if (body === text && first.toLowerCase() === title.toLowerCase()) body = text.split("\n").slice(1).join("\n");
    body = rewriteMarkdownLinks(body, { from: f.path, note: (href) => index.find(href, f.path), attachment: (href, name) => behind.take(href, name, f.path, own) });
    const cut = cutBody(tidyBody(body));
    if (cut.cut) left.cut++;
    const where = clampFolder(foldersOf(f.path));
    if (where.deep) left.deep++;
    const created = isoTime(f.modified, now);
    notes.push({ key: f.path, title, body: cut.body, folder: where.folder, tags: uniqueTags(inlineTags(cut.body)), ...(created ? { created } : {}), ...(own.size ? { files: [...own] } : {}) });
  }
  left.attachments = behind.behind;
  return summarise(notes, left, all);
}
