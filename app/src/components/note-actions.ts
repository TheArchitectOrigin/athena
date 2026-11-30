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
import { moveNoteTo } from "./folders-ui";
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
export async function deleteNoteForGood(note: Note, opts: { held?: AskFile[]; before?: () => void } = {}): Promise<boolean> {
  const held = opts.held ?? (await heldNoteFiles(resolveId(note.id)));
  const picked = await confirmChoice({
    title: "Delete this note permanently?",
    body: "It's removed from Athena everywhere, along with its links. This can't be undone. Archive it instead if you might want it back.",
    confirmLabel: "Delete permanently",
    danger: true,
    choice: deleteFilesChoice(held),
  });
  if (!picked) return false;
  opts.before?.();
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
