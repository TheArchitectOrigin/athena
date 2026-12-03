/**
 * The server side of a notes import (lib/notes-import.ts): exports from Obsidian, Apple Notes, Notion, Evernote, Google
 * Keep, Bear and Day One, read on the device and sent here as the parts "notes" and "links" of `/api/import/:source`
 * (netlify/lib/days/import-route.ts).
 *
 *  - notes: each note made once, in its folders (made when they aren't there, reused when they are), with its tags and
 *    the time it was first written. A note archived in the app it came from goes straight to Archived. A note
 *    imported before is left as it is, wherever it is now, and one the owner has since deleted stays deleted, so the
 *    same export again, or a newer one, adds only what's new. Links to other notes are written as their words. The
 *    answer gives each new note's id, so the app can add its pictures and files (through /api/files).
 *  - links: once every note is in, each note's links become links to the notes they point at, and where a picture or
 *    file sat that came over to the note's Files, a line names it, on a note whose body is still what the import wrote.
 *    A note the owner has changed since is left alone.
 *
 * Each note is remembered in collected_items under `import:<format>`, keyed by a blind index of its key (its path, or
 * Notion's page id) so the database holds no file names. An import doesn't start flows: these are notes the owner
 * already had, not new ones arriving.
 *
 * Nothing here logs a value.
 */
import { createHash } from "node:crypto";
import { archiveEntity, createNote, getNote, q, updateNote } from "#lib/db";
import { blindIndex, blindIndexes } from "#lib/data-box";
import { recordCollected } from "#lib/connectors";
import { createFolder, listFolders } from "#lib/note-folders";
import { nameTaken, newFolderProblem, type NoteFolder } from "#lib/note-folder-rules";
import { importLinkKeys, readLinked, readNotes, renderLinks, type ImportedNote } from "#lib/notes-import";
import { ImportInputError, type Importer } from "#lib/capabilities/importer";
import type { ImportCtx, ImportServer } from "./days/importer";

/** Where a format's notes are remembered in collected_items. */
const sourceOf = (format: string) => `import:${format}`;

const plainIndex = (s: string) => `sha256:${createHash("sha256").update(s).digest("hex")}`;

/** A note's key as stored: its blind index under the current data key, or a hash where encryption isn't set up. */
export function externalIdOf(format: string, key: string): string {
  const s = `notes-import:${format}:${key}`;
  return blindIndex("other", s) ?? plainIndex(s);
}

/** Every stored form a key may have: under each data key held, and the hash. */
function externalIdsOf(format: string, key: string): string[] {
  const s = `notes-import:${format}:${key}`;
  return [...blindIndexes("other", s), plainIndex(s)];
}

interface Seen {
  record_id: string;
  state: "live" | "archived" | "deleted";
}

/** What each key became before, if anything. */
async function seenBefore(format: string, keys: string[]): Promise<Map<string, Seen>> {
  const byId = new Map<string, string>();
  for (const k of keys) for (const id of externalIdsOf(format, k)) byId.set(id, k);
  const out = new Map<string, Seen>();
  if (!byId.size) return out;
  const rows = await q<{ external_id: string; record_id: string; state: Seen["state"] }>(
    `SELECT ci.external_id, ci.record_id,
            CASE WHEN n.id IS NULL THEN 'deleted' WHEN n.archived_at IS NOT NULL THEN 'archived' ELSE 'live' END AS state
     FROM collected_items ci LEFT JOIN notes n ON n.id = ci.record_id
     WHERE ci.source = $1 AND ci.kind = 'note' AND ci.external_id = ANY($2::text[])`,
    [sourceOf(format), [...byId.keys()]],
  );
  for (const r of rows) {
    const key = byId.get(r.external_id);
    if (key && !out.has(key)) out.set(key, { record_id: r.record_id, state: r.state });
  }
  return out;
}

/** The folders an import makes or reuses, one request at a time. */
class Folders {
  made = 0;
  /** Notes put higher up than their export had them, because Athena's folder limit was reached. */
  full = 0;
  private list: NoteFolder[] | null = null;

  /** The folder at `path`, made where it isn't there; the deepest one there can be when the limit is reached. */
  async at(path: string[]): Promise<string | null> {
    this.list ??= await listFolders();
    let parent: string | null = null;
    for (const name of path) {
      const have = nameTaken(this.list, name, parent);
      if (have) {
        parent = have.id;
        continue;
      }
      if (newFolderProblem(this.list, parent)) {
        this.full++;
        return parent;
      }
      try {
        const made = await createFolder({ name, parent_id: parent });
        this.list.push(made);
        this.made++;
        parent = made.id;
      } catch {
        // Made by another request just now, or a name Athena won't take: read them again and use what's there.
        this.list = await listFolders();
        const again = nameTaken(this.list, name, parent);
        if (!again) {
          this.full++;
          return parent;
        }
        parent = again.id;
      }
    }
    return parent;
  }
}

export interface NotesResult {
  /** Notes made by this request. */
  created: number;
  /** Of those, notes archived in the app they came from, put straight in Archived. */
  archived: number;
  /** Notes imported before, left as they are. */
  kept: number;
  /** Folders made. */
  folders_made: number;
  /** Notes put in a folder higher up because the folder limit was reached. */
  folders_full: number;
  /** The keys of the notes made, so the app knows which to send for links. */
  keys: string[];
  /** Each note made, by key: the app adds its pictures and files to it. */
  ids: Record<string, string>;
}

/** A batch of notes: each made once, in its folders, with its links as words for now. */
export async function importNotes(notes: ImportedNote[], ctx: Pick<ImportCtx, "manifest" | "provenance">): Promise<NotesResult> {
  const format = ctx.manifest.importer!.format;
  const before = await seenBefore(format, notes.map((n) => n.key));
  const folders = new Folders();
  const out: NotesResult = { created: 0, archived: 0, kept: 0, folders_made: 0, folders_full: 0, keys: [], ids: {} };
  for (const n of notes) {
    if (before.has(n.key)) {
      out.kept++;
      continue;
    }
    const folder_id = n.folder.length ? await folders.at(n.folder) : null;
    const note = await createNote({
      title: n.title,
      body: renderLinks(n.body, () => null),
      type: "note",
      source: ctx.manifest.id,
      tags: n.tags,
      folder_id,
      provenance: ctx.provenance ?? null,
      ...(n.created ? { created_at: n.created } : {}),
    });
    await recordCollected({ source: sourceOf(format), kind: "note", externalId: externalIdOf(format, n.key), recordId: note.id, title: n.title, itemDate: n.created?.slice(0, 10) ?? null, provenance: ctx.provenance ?? null });
    out.created++;
    out.keys.push(n.key);
    out.ids[n.key] = note.id;
    if (n.archived && (await archiveEntity("note", note.id))) out.archived++;
  }
  out.folders_made = folders.made;
  out.folders_full = folders.full;
  return out;
}

export interface LinksResult {
  /** Notes whose links now go to the notes they point at. */
  linked: number;
  /** Notes changed since the import, left alone. */
  changed: number;
}

/** The links pass: each note's links made links to the notes they became, where its body is still the import's. */
export async function linkNotes(items: Array<{ key: string; body: string; files?: string[] }>, ctx: Pick<ImportCtx, "manifest">): Promise<LinksResult> {
  const format = ctx.manifest.importer!.format;
  const keys = new Set<string>();
  for (const i of items) {
    keys.add(i.key);
    for (const k of importLinkKeys(i.body)) keys.add(k);
  }
  const seen = await seenBefore(format, [...keys]);
  const live = (k: string) => {
    const s = seen.get(k);
    return s?.state === "live" ? s.record_id : null;
  };
  const out: LinksResult = { linked: 0, changed: 0 };
  for (const i of items) {
    const id = live(i.key);
    if (!id) continue;
    const plain = renderLinks(i.body, () => null);
    const came = new Set(i.files ?? []);
    const next = renderLinks(i.body, live, (path) => came.has(path));
    if (next === plain) continue;
    const note = await getNote(id);
    // Linked already (a links batch sent again).
    if (note?.body === next) continue;
    if (!note || note.body !== plain) {
      out.changed++;
      continue;
    }
    await updateNote(id, { body: next }, { by: "import" });
    out.linked++;
  }
  return out;
}

/** A notes import's pure part: it tells its files apart, and takes notes rather than days. */
export function notesImporter(source: string, sniff: Importer["sniff"]): Importer {
  const refuse = () => {
    throw new ImportInputError("This import takes notes: send the part notes");
  };
  return { source, sniff, parse: async () => refuse(), read: refuse, emit: () => ({}) };
}

/** The server part every notes import shares: its parts, notes and links. */
export function notesImportServer(source: string, sniff: Importer["sniff"]): ImportServer {
  return {
    importer: notesImporter(source, sniff),
    parts: {
      notes: (b, ctx) => importNotes(readNotes(b.notes), ctx),
      links: (b, ctx) => linkNotes(readLinked(b.notes), ctx),
    },
  };
}
