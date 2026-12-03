// Bear, read on the device from a Markdown or TextBundle export: each note a note, titled by its first heading, with
// Bear's tags (#tag, #nested/tag, #multi word tag#) as tags and its [[links]] as links between the notes. Bear has no
// folders of its own, but an export from a tag puts nested tags in folders, and those are kept.
import {
  Attachments,
  NoteIndex,
  baseName,
  clampFolder,
  cleanTag,
  cutBody,
  importLink,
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

/** How sure a file is a Bear export. */
export function sniffBear(name: string, head: string): number {
  if (/bear/i.test(name) || /\.textbundle\//i.test(head) || /\.bear2bk$/i.test(name)) return 0.9;
  return 0;
}

/** Bear's tags: #tag, #nested/tag and #tag with spaces#, outside code. */
export function bearTags(body: string): string[] {
  const prose = body.replace(/```[\s\S]*?```|`[^`\n]*`/g, " ");
  const spaced: string[] = [];
  const rest = prose.replace(/(^|\s)#([^\s#][^#\n]*?[^\s#])#(?=[\s.,;:!?)]|$)/g, (all, pre: string, tag: string) => {
    if (!/\s/.test(tag)) return all;
    spaced.push(cleanTag(tag));
    return pre;
  });
  return [...spaced.filter(Boolean), ...inlineTags(rest)];
}

/**
 * Each note as a Markdown file: a TextBundle's text in place of its folder (`inside` keeps where its text really is,
 * so its pictures are found beside it), anything else in a bundle an attachment.
 */
function notesIn(files: ExportFile[]): { pages: ExportFile[]; attachments: string[]; inside: Map<string, string> } {
  const pages: ExportFile[] = [];
  const attachments: string[] = [];
  const inside = new Map<string, string>();
  for (const f of files) {
    const bundle = /^(.*?\.textbundle)\/(.+)$/i.exec(f.path);
    if (bundle) {
      if (/^text\.(md|markdown|txt)$/i.test(bundle[2])) {
        const path = bundle[1].replace(/\.textbundle$/i, ".md");
        pages.push({ ...f, path });
        inside.set(path, f.path);
      } else if (/^assets\//i.test(bundle[2])) attachments.push(f.path);
    } else if (/\.(md|markdown|txt)$/i.test(f.path)) pages.push(f);
    else if (isAttachment(f.path)) attachments.push(f.path);
  }
  return { pages, attachments, inside };
}

export function parseBear(files: ExportFile[], now = new Date()): NotesParse {
  const left = noneLeft();
  const everything = underRoot(files).filter((f) => !f.path.split("/").some((p) => p.startsWith(".")));
  const { pages: all, attachments, inside } = notesIn(everything);
  const behind = new Attachments(attachments);
  const pages = all.filter((f) => f.text.replace(/^\uFEFF/, "").trim());
  left.empty = all.length - pages.length;
  const titleOf = (f: ExportFile) => /^\s*#\s+(.+?)\s*#*\s*$/m.exec(f.text.replace(/^\uFEFF/, "").split("\n").find((l) => l.trim()) ?? "")?.[1] ?? baseName(f.path);
  const byTitle = new Map<string, string>();
  for (const f of pages) if (!byTitle.has(titleOf(f).toLowerCase())) byTitle.set(titleOf(f).toLowerCase(), f.path);
  const index = new NoteIndex(pages.map((f) => f.path));
  const notes: ImportedNote[] = [];
  for (const f of pages) {
    const own = new Set<string>();
    const text = tidyBody(f.text.replace(/^\uFEFF/, ""));
    const title = titleOf(f);
    const first = text.split("\n")[0];
    let body = /^#\s/.test(first) ? text.split("\n").slice(1).join("\n") : text;
    // [[Note]], [[Note/Heading]] and [[Note|words]]: Bear links a note by its title.
    body = body.replace(/\[\[([^\]|\n]+?)(?:\|([^\]\n]+))?\]\]/g, (_all, target: string, alias: string | undefined) => {
      const [name, heading] = target.split("/");
      const found = byTitle.get(name.trim().toLowerCase()) ?? byTitle.get(target.trim().toLowerCase()) ?? index.find(name.trim(), f.path);
      const words = alias?.trim() || (heading && found ? `${name.trim()} › ${heading.trim()}` : target.trim());
      return found ? importLink(words, found) : words;
    });
    body = rewriteMarkdownLinks(body, { from: f.path, note: (href) => index.find(href, f.path), attachment: (href, name) => behind.take(href, name, inside.get(f.path) ?? f.path, own) });
    const cut = cutBody(tidyBody(body));
    if (cut.cut) left.cut++;
    const where = clampFolder(f.path.split("/").slice(0, -1));
    if (where.deep) left.deep++;
    const created = isoTime(f.modified, now);
    notes.push({ key: f.path, title, body: cut.body, folder: where.folder, tags: uniqueTags(bearTags(text)), ...(created ? { created } : {}), ...(own.size ? { files: [...own] } : {}) });
  }
  left.attachments = behind.behind;
  return summarise(notes, left, everything);
}
