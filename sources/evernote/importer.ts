// Evernote's .enex export, read on the device: each note in it a note, its HTML (ENML) as Markdown, its tags as tags
// and its notebook, the .enex file's name, as a folder. Evernote writes one file per notebook. Pictures, attached
// files and encrypted text stay behind; links to other Evernote notes keep their words.
import { htmlToMarkdown, decodeEntities } from "#lib/html-markdown";
import { baseName, clampFolder, cutBody, isoTime, noneLeft, summarise, tidyBody, underRoot, uniqueTags, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";

/** How sure a file is an Evernote export. */
export function sniffEvernote(name: string, head: string): number {
  if (/\.enex$/i.test(name) || /<en-export\b/.test(head)) return 0.95;
  return /evernote/i.test(name) ? 0.7 : 0;
}

const field = (xml: string, tag: string) => {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return m ? decodeEntities(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim() : "";
};

/** Evernote's time, 20240302T091530Z, as ISO. */
export function enexTime(v: string): string | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : undefined;
}

/** A note's ENML: in CDATA, or written with its markup escaped. */
function contentOf(note: string): string {
  const cdata = /<content>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/content>/.exec(note);
  if (cdata) return cdata[1];
  const plain = /<content>([\s\S]*?)<\/content>/.exec(note);
  return plain ? decodeEntities(plain[1]) : "";
}

export function parseEvernote(files: ExportFile[], now = new Date()): NotesParse {
  const left = noneLeft();
  const notes: ImportedNote[] = [];
  const exports = underRoot(files).filter((f) => /\.enex$/i.test(f.path));
  // One file is one notebook; a single file exported from everything is no notebook at all.
  const named = exports.length > 1 || !/^(evernote|export|my notes|all notes)/i.test(baseName(exports[0]?.path ?? ""));
  for (const f of exports) {
    const notebook = named ? baseName(f.path) : "";
    let i = 0;
    for (const m of f.text.matchAll(/<note>([\s\S]*?)<\/note>/g)) {
      const xml = m[1].replace(/<resource>[\s\S]*?<\/resource>/g, () => "<resource/>");
      i++;
      const title = field(xml, "title") || "Untitled";
      const body = htmlToMarkdown(contentOf(xml), { attachment: () => left.attachments++, locked: () => left.locked++ });
      const tags = [...xml.matchAll(/<tag>([\s\S]*?)<\/tag>/g)].map((t) => decodeEntities(t[1]));
      if (!body.trim() && title === "Untitled") {
        left.empty++;
        continue;
      }
      const cut = cutBody(tidyBody(body));
      if (cut.cut) left.cut++;
      const where = clampFolder(notebook ? [notebook] : []);
      const created = isoTime(enexTime(field(xml, "created")) ?? "", now) ?? isoTime(enexTime(field(xml, "updated")) ?? "", now);
      // ENEX gives notes no id: a note is its notebook, its title and when it was made.
      const key = `${baseName(f.path)}#${field(xml, "created") || i}#${title}`;
      notes.push({ key, title, body: cut.body, folder: where.folder, tags: uniqueTags(tags), ...(created ? { created } : {}) });
    }
  }
  return summarise(notes, left);
}
