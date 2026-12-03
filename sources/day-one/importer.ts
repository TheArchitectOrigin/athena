// Day One's JSON export, read on the device: each entry a note dated when it was written, so it shows on that day in
// Days, in a folder named after its journal (each journal is a .json file in the zip), with its tags as tags. An entry's
// first line is its title. Photos, videos and audio stay behind.
import { baseName, clampFolder, cutBody, isoTime, noneLeft, summarise, tidyBody, underRoot, uniqueTags, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";

/** How sure a file is a Day One export. */
export function sniffDayOne(name: string, head: string): number {
  if (/day ?one/i.test(name) || (/"entries"\s*:/.test(head) && /"creationDate"/.test(head))) return 0.9;
  return 0;
}

interface Entry {
  uuid?: string;
  creationDate?: string;
  text?: string;
  tags?: string[];
  photos?: unknown[];
  videos?: unknown[];
  audios?: unknown[];
  pdfAttachments?: unknown[];
}

const media = (e: Entry) => [e.photos, e.videos, e.audios, e.pdfAttachments].reduce<number>((n, x) => n + (Array.isArray(x) ? x.length : 0), 0);

export function parseDayOne(files: ExportFile[], now = new Date()): NotesParse {
  const left = noneLeft();
  const notes: ImportedNote[] = [];
  const journals = underRoot(files).filter((f) => /\.json$/i.test(f.path));
  for (const f of journals) {
    let entries: Entry[];
    try {
      const j = JSON.parse(f.text) as { entries?: Entry[] };
      entries = Array.isArray(j?.entries) ? j.entries : [];
    } catch {
      continue;
    }
    const journal = baseName(f.path);
    for (const e of entries) {
      if (!e || typeof e !== "object") continue;
      left.attachments += media(e);
      // Day One's own links to its photos and other media.
      const text = tidyBody((e.text ?? "").replace(/!?\[[^\]]*\]\(dayone-moment:[^)]*\)/g, ""));
      if (!text) {
        left.empty++;
        continue;
      }
      const [first, ...rest] = text.split("\n");
      // The title is plain text: Day One's Markdown escapes come off it.
      const heading = first.replace(/^#+\s*/, "").replace(/\\([.\-!#()+_[\]{}>|`~*])/g, "$1").trim();
      const title = heading.length <= 120 ? heading : `${heading.slice(0, 117).trimEnd()}…`;
      const body = heading.length <= 120 ? rest.join("\n") : text;
      const cut = cutBody(tidyBody(body));
      if (cut.cut) left.cut++;
      const created = isoTime(e.creationDate, now);
      notes.push({
        key: e.uuid || `${journal}#${e.creationDate}`,
        title: title || "Untitled",
        body: cut.body,
        folder: clampFolder([journal]).folder,
        tags: uniqueTags(Array.isArray(e.tags) ? e.tags : []),
        ...(created ? { created } : {}),
      });
    }
  }
  return summarise(notes, left);
}
