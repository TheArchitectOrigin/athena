// An Obsidian vault, read on the device: each Markdown file a note, its folders as folders, tags from the front matter
// and the text, [[wikilinks]] as links between the notes. Pictures, other files and Obsidian's own settings stay behind.
import {
  Attachments,
  NoteIndex,
  baseName,
  clampFolder,
  cutBody,
  dropTitleHeading,
  frontList,
  importLink,
  inlineTags,
  isAttachment,
  isoTime,
  noneLeft,
  rewriteMarkdownLinks,
  splitFrontMatter,
  summarise,
  tidyBody,
  underRoot,
  uniqueTags,
  type ExportFile,
  type ImportedNote,
  type NotesParse,
} from "#lib/notes-import";

const NOTE = /\.md$/i;
/** Obsidian's settings, its trash and any other hidden folder. */
const hidden = (path: string) => path.split("/").some((p) => p.startsWith("."));

/** How sure a file is a vault's note, or a zip of one. */
export function sniffObsidian(name: string, head: string): number {
  if (/\.obsidian\//.test(head) || /obsidian/i.test(name)) return 0.9;
  return /\[\[[^\]]+\]\]/.test(head) && /\.(md|zip)$/i.test(name) ? 0.6 : 0;
}

const WIKILINK = /(!?)\[\[([^\]|#^\n]*)(?:#\^?([^\]|\n]*))?(?:\|([^\]\n]*))?\]\]/g;

export function parseObsidian(files: ExportFile[], now = new Date()): NotesParse {
  const all = underRoot(files).filter((f) => !hidden(f.path));
  const left = noneLeft();
  const behind = new Attachments(all.filter((f) => isAttachment(f.path)).map((f) => f.path));
  const notesIn = all.filter((f) => NOTE.test(f.path));
  const pages = notesIn.filter((f) => splitFrontMatter(f.text).body.trim());
  left.empty = notesIn.length - pages.length;
  const index = new NoteIndex(pages.map((f) => f.path));
  const notes: ImportedNote[] = [];
  for (const f of pages) {
    const own = new Set<string>();
    const { data, body: raw } = splitFrontMatter(f.text);
    const title = baseName(f.path);
    let body = tidyBody(dropTitleHeading(raw, title))
      // Obsidian's comments are for the writer only.
      .replace(/%%[\s\S]*?%%/g, "")
      // Block ids (^abc123) at a line's end.
      .replace(/[ \t]+\^[A-Za-z0-9-]+$/gm, "");
    body = body.replace(WIKILINK, (_all, bang: string, target: string, sub: string | undefined, alias: string | undefined) => {
      const name = target.trim();
      if (!name) return alias?.trim() || sub?.trim() || "";
      const found = index.find(name, f.path);
      if (bang && !found) return behind.take(name, name.split("/").pop() ?? name, f.path, own);
      const text = alias?.trim() || (sub ? `${name} › ${sub.trim()}` : name);
      return found ? importLink(text, found) : text;
    });
    body = rewriteMarkdownLinks(body, { from: f.path, note: (href) => index.find(href, f.path), attachment: (href, name) => behind.take(href, name, f.path, own) });
    const cut = cutBody(tidyBody(body));
    if (cut.cut) left.cut++;
    const where = clampFolder(f.path.split("/").slice(0, -1));
    if (where.deep) left.deep++;
    const created = isoTime(data.created ?? data["date created"] ?? data.date ?? data.created_at, now) ?? isoTime(f.modified, now);
    notes.push({
      key: f.path,
      title,
      body: cut.body,
      folder: where.folder,
      tags: uniqueTags([...frontList(data.tags ?? data.tag, true), ...inlineTags(cut.body)]),
      ...(created ? { created } : {}),
      ...(own.size ? { files: [...own] } : {}),
    });
  }
  left.attachments = behind.behind;
  return summarise(notes, left, all);
}
