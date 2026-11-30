/**
 * What can be done to a note from outside it: copy its link, archive it with
 * an undo, delete it for good. The note view's own menu (note-detail.ts) and
 * the Notes list's context menu (views/notes.ts) both use these, so a note
 * behaves the same wherever it's acted on.
 */

import { isEncryptedPlaceholder } from "../../../lib/encrypted";
import { openAsk } from "../lib/open-ask";
import { deleteNoteLocal, resolveId, setNoteArchivedLocal } from "../db/sync";
import { deleteFilesChoice, filesDeletedWithNote, heldNoteFiles } from "./attachments";
import { confirmChoice } from "./confirm";
import type { ContextMenuSpec, MenuGroup } from "./context-menu";
import { moveNoteTo, moveNotesWithUndo, openMoveTo } from "./folders-ui";
import { noteParts } from "./note-row";
import { showToast } from "./toast";
import type { AskFile, Note } from "../types";

/** The note's address in this copy of Athena. */
export const noteUrl = (id: string) => `${location.origin}/#/notes/${encodeURIComponent(resolveId(id))}`;

/** A note this copy of Athena can't decrypt: it can be read about, not filed or written out. */
export const noteLocked = (note: Pick<Note, "title" | "body">) => isEncryptedPlaceholder(note.title) || isEncryptedPlaceholder(note.body);

export async function copyNoteLink(id: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(noteUrl(id));
    showToast("Link copied", { icon: "link" });
  } catch {
    showToast("Couldn't copy the link", { icon: "close" });
  }
}

/** Archive, with Undo on the toast. */
export async function archiveNoteWithUndo(note: Note): Promise<void> {
  const archived = { ...note };
  await setNoteArchivedLocal(archived, true);
  showToast("Note archived", {
    icon: "archive",
    action: { label: "Undo", run: () => void setNoteArchivedLocal(archived, false) },
  });
}

/**
 * Ask, then delete for good. Files a conversation still has stay unless the
 * box is ticked. `held` is the note's files where the caller already knows
 * them; otherwise they're asked for. `before` runs once it's confirmed.
 * Returns whether it was deleted.
 */
export async function deleteNoteForGood(note: Note, opts: { held?: AskFile[]; before?: () => void | Promise<void> } = {}): Promise<boolean> {
  const held = opts.held ?? (await heldNoteFiles(resolveId(note.id)));
  const picked = await confirmChoice({
    title: "Delete this note permanently?",
    body: "It's removed from Athena everywhere, along with its links. This can't be undone. Archive it instead if you might want it back.",
    confirmLabel: "Delete permanently",
    danger: true,
    choice: deleteFilesChoice(held),
  });
  if (!picked) return false;
  await opts.before?.();
  await deleteNoteLocal(note, { files: picked.choice });
  showToast(await filesDeletedWithNote(held, picked.choice), { icon: "trash" });
  return true;
}

export interface NoteMenuActions {
  open: () => void;
  /** Archive and delete go through the open note where it's showing, so its editor doesn't save it back. */
  archive?: () => void;
  remove?: () => void;
}

/** A note row's context menu: open, ask, copy, file, archive, delete. */
export function noteMenu(note: Note, acts: NoteMenuActions, preview?: HTMLElement | null): ContextMenuSpec {
  const { title } = noteParts(note);
  const locked = noteLocked(note);
  const groups: MenuGroup[] = [
    [
      { id: "open", label: "Open", icon: "note", run: acts.open },
      { id: "ask", label: "Ask about this", icon: "chat", run: () => openAsk({ context: { kind: "note", id: resolveId(note.id), label: title } }) },
      { id: "copy-link", label: "Copy link", icon: "link", run: () => void copyNoteLink(note.id) },
    ],
    // Not for a note this copy can't read, as in the note's own menu.
    locked ? [] : [{ id: "move", label: "Move to…", icon: "folder", run: () => moveNoteTo(resolveId(note.id), note.folder_id ?? null) }],
    [{ id: "archive", label: "Archive", icon: "archive", run: acts.archive ?? (() => void archiveNoteWithUndo(note)) }],
    [{ id: "delete", label: "Delete permanently", icon: "trash", destructive: true, run: acts.remove ?? (() => void deleteNoteForGood(note)) }],
  ];
  return { label: title, groups, preview };
}

// ---------- Several notes at once (Shift- or ⌘-click in the Notes list) ----------

const notesWord = (n: number) => (n === 1 ? "1 note" : `${n} notes`);

/** Copy each note's address, one a line. */
export async function copyNoteLinks(notes: Note[]): Promise<void> {
  try {
    await navigator.clipboard.writeText(notes.map((n) => noteUrl(n.id)).join("\n"));
    showToast(notes.length === 1 ? "Link copied" : `${notes.length} links copied`, { icon: "link" });
  } catch {
    showToast("Couldn't copy the links", { icon: "close" });
  }
}

/** Archive them all, with one Undo for the lot. `before` runs first. */
export async function archiveNotesWithUndo(notes: Note[], opts: { before?: () => void | Promise<void> } = {}): Promise<void> {
  const archived = notes.map((n) => ({ ...n }));
  await opts.before?.();
  for (const n of archived) await setNoteArchivedLocal(n, true);
  showToast(`${notesWord(archived.length)} archived`, {
    icon: "archive",
    action: {
      label: "Undo",
      run: () => {
        void (async () => {
          for (const n of archived) await setNoteArchivedLocal(n, false);
        })();
      },
    },
  });
}

/** Ask once, then delete them all for good. Files a conversation still has stay unless the box is ticked. */
export async function deleteNotesForGood(notes: Note[], opts: { before?: () => void | Promise<void> } = {}): Promise<boolean> {
  if (notes.length === 1) return deleteNoteForGood(notes[0], opts);
  const held = (await Promise.all(notes.map((n) => heldNoteFiles(resolveId(n.id))))).flat();
  const picked = await confirmChoice({
    title: `Delete ${notes.length} notes permanently?`,
    body: "They're removed from Athena everywhere, along with their links. This can't be undone. Archive them instead if you might want them back.",
    confirmLabel: `Delete ${notes.length}`,
    danger: true,
    choice: deleteFilesChoice(held),
  });
  if (!picked) return false;
  await opts.before?.();
  for (const n of notes) await deleteNoteLocal(n, { files: picked.choice });
  if (picked.choice && held.length) await filesDeletedWithNote(held, true);
  showToast(picked.choice && held.length ? `Deleted ${notes.length} notes and their files` : `Deleted ${notes.length} notes`, { icon: "trash" });
  return true;
}

export interface NotesMenuActions {
  /** Runs once an archive or delete is going ahead, e.g. to let go of a note open beside the list. */
  before?: () => void | Promise<void>;
  /** After it's done: the selection goes. */
  done?: () => void;
}

/** The menu for several picked notes: each entry says how many it acts on. */
export function notesMenu(notes: Note[], acts: NotesMenuActions = {}): ContextMenuSpec {
  const n = notes.length;
  const ids = notes.map((x) => resolveId(x.id));
  const locked = notes.some(noteLocked);
  const folders = new Set(notes.map((x) => x.folder_id ?? null));
  return {
    label: notesWord(n),
    groups: [
      [{ id: "copy-links", label: `Copy ${n} links`, icon: "link", run: () => void copyNoteLinks(notes) }],
      [
        {
          id: "move",
          label: `Move ${n} to…`,
          icon: "folder",
          disabled: locked,
          hint: locked ? "Some can't be read here" : undefined,
          run: () =>
            openMoveTo({
              title: `Move ${notesWord(n)}`,
              // Where they all are, if they're together; otherwise nowhere is marked.
              current: folders.size === 1 ? [...folders][0] : undefined,
              noneLabel: "No folder",
              pick: async (to) => {
                await moveNotesWithUndo(ids, to);
                acts.done?.();
              },
            }),
        },
      ],
      [
        {
          id: "archive",
          label: `Archive ${n}`,
          icon: "archive",
          run: () => void archiveNotesWithUndo(notes, { before: acts.before }).then(() => acts.done?.()),
        },
      ],
      [
        {
          id: "delete",
          label: `Delete ${n}`,
          icon: "trash",
          destructive: true,
          run: () => void deleteNotesForGood(notes, { before: acts.before }).then((gone) => gone && acts.done?.()),
        },
      ],
    ],
  };
}
