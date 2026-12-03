// Google Keep, from a Google Takeout zip, read on the device: each note's JSON (Takeout/Keep/*.json) a note, a list as
// a to-do list, its labels as tags. A note archived in Keep goes straight to Archived; one in Keep's trash is left out.
// Keep has no folders. Links saved on a note are listed at its foot. Its pictures, beside the JSON in Keep's folder,
// can come over to the note's Files; recordings stay behind.
import { cutBody, isoTime, keepable, noneLeft, normalPath, summarise, tidyBody, uniqueTags, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";

/** How sure a file is a Takeout with Keep in it. */
export function sniffGoogleKeep(name: string, head: string): number {
  if (/(^|\/)Keep\/[^/]+\.json/.test(head) || /keep/i.test(name)) return 0.9;
  return /^takeout/i.test(name) ? 0.55 : 0;
}

interface KeepNote {
  title?: string;
  textContent?: string;
  listContent?: Array<{ text?: string; isChecked?: boolean }>;
  labels?: Array<{ name?: string }>;
  annotations?: Array<{ url?: string; title?: string }>;
  attachments?: Array<{ filePath?: string; mimetype?: string }>;
  isTrashed?: boolean;
  isArchived?: boolean;
  createdTimestampUsec?: number;
  userEditedTimestampUsec?: number;
}

/** A Keep time, in microseconds since 1970, as ISO. */
const usec = (v: unknown, now: Date) => (typeof v === "number" && v > 0 ? isoTime(Math.floor(v / 1000), now) : undefined);

/** A note's first line, as its title when it has none of its own. */
const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim().replace(/^[-*]\s+(\[[ x]\]\s+)?/, "").slice(0, 80) ?? "";

export function parseGoogleKeep(files: ExportFile[], now = new Date()): NotesParse {
  const left = noneLeft();
  const notes: ImportedNote[] = [];
  // Keep's folder in a Takeout, or loose JSON files from it.
  const all = files.map((f) => ({ ...f, path: normalPath(f.path) }));
  const have = new Map(all.map((f) => [f.path.toLowerCase(), f.path]));
  const inKeep = all.filter((f) => /(^|\/)Keep\/[^/]+\.json$/i.test(f.path));
  for (const f of inKeep.length ? inKeep : all.filter((x) => /\.json$/i.test(x.path))) {
    let n: KeepNote;
    try {
      n = JSON.parse(f.text) as KeepNote;
    } catch {
      continue;
    }
    if (!n || typeof n !== "object" || (n.textContent === undefined && n.listContent === undefined && n.title === undefined)) continue;
    if (n.isTrashed) {
      left.trashed++;
      continue;
    }
    // A picture sits beside the note's JSON, under the name it gives.
    const own = new Set<string>();
    const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/") + 1) : "";
    for (const a of Array.isArray(n.attachments) ? n.attachments : []) {
      const path = typeof a?.filePath === "string" ? have.get(`${dir}${a.filePath}`.toLowerCase()) : undefined;
      if (path && keepable(path)) own.add(path);
      else left.attachments++;
    }
    const list = Array.isArray(n.listContent) ? n.listContent.filter((i) => i?.text?.trim()).map((i) => `- [${i.isChecked ? "x" : " "}] ${i.text!.trim().replace(/\n+/g, " ")}`) : [];
    let body = [n.textContent?.trim() ?? "", list.join("\n")].filter(Boolean).join("\n\n");
    const links = (n.annotations ?? []).filter((a) => typeof a?.url === "string" && /^https?:/i.test(a.url) && !body.includes(a.url));
    if (links.length) body += `${body ? "\n\n" : ""}${links.map((a) => `- [${(a.title?.trim() || a.url!).replace(/([\\[\]])/g, "\\$1")}](${a.url})`).join("\n")}`;
    const named = n.title?.trim() ?? "";
    if (!body.trim() && !named) {
      left.empty++;
      continue;
    }
    const title = named || firstLine(body) || "Untitled";
    // A note without a title of its own keeps its first line as its first line.
    const cut = cutBody(tidyBody(body));
    if (cut.cut) left.cut++;
    const created = usec(n.createdTimestampUsec, now) ?? usec(n.userEditedTimestampUsec, now) ?? isoTime(f.modified, now);
    notes.push({
      key: f.path.split("/").pop()!,
      title,
      body: cut.body,
      folder: [],
      tags: uniqueTags((n.labels ?? []).map((l) => l?.name ?? "")),
      ...(created ? { created } : {}),
      ...(n.isArchived ? { archived: true as const } : {}),
      ...(own.size ? { files: [...own] } : {}),
    });
  }
  return summarise(notes, left, all);
}
