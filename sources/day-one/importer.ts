// Day One's JSON export, read on the device: each entry a note dated when it was written, so it shows on that day in
// Days, in a folder named after its journal (each journal is a .json file in the zip), with its tags as tags. An entry's
// first line is its title. Its photos and PDFs, when the export has its media, can come over to the note's Files, with a
// line where the entry showed each; videos and audio stay behind.
import { baseName, clampFolder, cutBody, importFile, isoTime, keepable, noneLeft, summarise, tidyBody, underRoot, uniqueTags, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";

/** How sure a file is a Day One export. */
export function sniffDayOne(name: string, head: string): number {
  if (/day ?one/i.test(name) || (/"entries"\s*:/.test(head) && /"creationDate"/.test(head))) return 0.9;
  return 0;
}

interface Media {
  identifier?: string;
  md5?: string;
  type?: string;
}

interface Entry {
  uuid?: string;
  creationDate?: string;
  text?: string;
  tags?: string[];
  photos?: Media[];
  videos?: unknown[];
  audios?: unknown[];
  pdfAttachments?: Media[];
}

const list = <T>(x: T[] | undefined): T[] => (Array.isArray(x) ? x : []);

export function parseDayOne(files: ExportFile[], now = new Date()): NotesParse {
  const left = noneLeft();
  const notes: ImportedNote[] = [];
  const all = underRoot(files);
  const journals = all.filter((f) => /\.json$/i.test(f.path));
  // Day One keeps each photo as photos/<md5>.<type> and each PDF as pdfs/<md5>.pdf.
  const byName = new Map(all.filter((f) => /(^|\/)(photos|pdfs)\/[^/]+$/i.test(f.path)).map((f) => [f.path.split("/").pop()!.toLowerCase(), f.path]));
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
      left.attachments += list(e.videos).length + list(e.audios).length;
      const own = new Set<string>();
      const files = new Map<string, string>();
      for (const m of [...list(e.photos), ...list(e.pdfAttachments).map((p) => ({ ...p, type: p.type ?? "pdf" }))]) {
        const path = m?.md5 ? byName.get(`${m.md5}.${(m.type ?? "jpeg").toLowerCase()}`) : undefined;
        if (path && keepable(path)) {
          own.add(path);
          if (m.identifier) files.set(m.identifier, path);
        } else left.attachments++;
      }
      // Day One's own links to its photos and other media: a line naming each that comes over.
      const text = tidyBody(
        (e.text ?? "").replace(/!?\[[^\]]*\]\(dayone-moment:\/*(?:[a-z]+\/)?([^)\s]*)\)/gi, (_all, id: string) => {
          const path = files.get(id);
          return path ? importFile(path.split("/").pop()!, path) : "";
        }),
      );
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
        ...(own.size ? { files: [...own] } : {}),
      });
    }
  }
  return summarise(notes, left, all);
}
