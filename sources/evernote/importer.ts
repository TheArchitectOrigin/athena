// Evernote's .enex export, read on the device: each note in it a note, its HTML (ENML) as Markdown, its tags as tags
// and its notebook, the .enex file's name, as a folder. Evernote writes one file per notebook. Pictures and PDFs are in
// the file itself, as base64, and can come over to the note's Files; other attachments and encrypted text stay
// behind. Links to other Evernote notes keep their words.
import { htmlToMarkdown, decodeEntities } from "#lib/html-markdown";
import { baseName, clampFolder, cutBody, importFile, isoTime, keepable, noneLeft, summarise, tidyBody, underRoot, uniqueTags, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf" };

interface Resource {
  mime: string;
  name: string;
  data: string;
}

/** A note's resources, in order: their type, file name and base64 data. */
function resourcesOf(note: string): Resource[] {
  return [...note.matchAll(/<resource>([\s\S]*?)<\/resource>/g)].map((r, i) => {
    const mime = field(r[1], "mime").toLowerCase();
    const named = field(r[1], "file-name").replace(/[\\/]/g, "-");
    const ext = EXT[mime] ?? "";
    return { mime, name: named || `Attachment ${i + 1}${ext ? `.${ext}` : ""}`, data: /<data[^>]*>([\s\S]*?)<\/data>/.exec(r[1])?.[1] ?? "" };
  });
}

/** base64 as bytes. */
function bytesOf(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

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
  const blobs: ExportFile[] = [];
  const exports = underRoot(files).filter((f) => /\.enex$/i.test(f.path));
  // One file is one notebook; a single file exported from everything is no notebook at all.
  const named = exports.length > 1 || !/^(evernote|export|my notes|all notes)/i.test(baseName(exports[0]?.path ?? ""));
  for (const f of exports) {
    const notebook = named ? baseName(f.path) : "";
    let i = 0;
    for (const m of f.text.matchAll(/<note>([\s\S]*?)<\/note>/g)) {
      const resources = resourcesOf(m[1]);
      const xml = m[1].replace(/<resource>[\s\S]*?<\/resource>/g, () => "<resource/>");
      i++;
      const title = field(xml, "title") || "Untitled";
      // Each resource as a file of its own, under a path no other note's shares.
      const base = `${notebook || "Evernote"}/${i}`;
      const own = new Set<string>();
      const paths = resources.map((r, k) => {
        const path = `${base}/${k + 1}/${r.name}`;
        if (keepable(path) || (EXT[r.mime] && keepable(`x.${EXT[r.mime]}`))) {
          const named = keepable(path) ? path : `${path}.${EXT[r.mime]}`;
          blobs.push({ path: named, text: "", open: async () => new Blob([bytesOf(r.data) as BlobPart], { type: r.mime }) });
          return named;
        }
        return null;
      });
      // An en-media is the next resource of its type not yet shown.
      const shown = new Set<number>();
      const body = htmlToMarkdown(contentOf(xml), {
        attachment: (attrs) => {
          const k = resources.findIndex((r, j) => !shown.has(j) && (!attrs.type || r.mime === attrs.type.toLowerCase()));
          if (k < 0) {
            left.attachments++;
            return "";
          }
          shown.add(k);
          const path = paths[k];
          if (!path) return "";
          own.add(path);
          return importFile(resources[k].name, path);
        },
        locked: () => left.locked++,
      });
      // Resources the note doesn't show still belong to it; ones Athena doesn't keep stay behind.
      for (const p of paths) {
        if (p) own.add(p);
        else left.attachments++;
      }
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
      notes.push({ key, title, body: cut.body, folder: where.folder, tags: uniqueTags(tags), ...(created ? { created } : {}), ...(own.size ? { files: [...own] } : {}) });
    }
  }
  return summarise(notes, left, blobs);
}
