/**
 * A note's way out: "Send to …" in its menu for each source that provides
 * `documents` (Google Docs, Notion; lib/capabilities/documents.ts names them),
 * and a strip under the title for each doc or page made from it, with Open
 * and Undo (lib/documents.ts on the server).
 *
 * Sending again updates the same doc or page. Undo trashes the doc in Drive,
 * or moves the Notion page Athena made under "Removed by Athena"; nothing else
 * in the account is ever touched.
 */
import "../styles/documents.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { brandLogo } from "./brand-logo";
import { showToast } from "./toast";
import { relativeTime } from "../lib/format";
import { documentsProviders, loadDocumentAccounts, loadExports, sendToDocuments, undoDocument, type DocumentExport, type DocumentProvider } from "../db/documents";
import { documentsName, documentsProvider, documentsWhere } from "../../../lib/capabilities/documents";

export interface NoteDocuments {
  /** The strip that lists where this note went. */
  el: HTMLElement;
  /** Show the strip for this note (null: a new note, not saved yet). */
  show(noteId: string | null): void;
  send(provider: DocumentProvider): Promise<void>;
}

/** The note menu's "Send to …" items, one per documents provider, in order. */
export function sendMenu(): Array<{ provider: DocumentProvider; label: string }> {
  return documentsProviders().map((p) => ({ provider: p.id, label: `Send to ${p.label}` }));
}

export function noteDocuments(opts: { title: () => string; save: () => Promise<void>; noteId: () => string | null }): NoteDocuments {
  const el = h("section", { class: "note-docs", "aria-label": "Sent from this note", hidden: true });
  let current: string | null = null;
  let rows: DocumentExport[] = [];
  const busy = new Set<string>();

  const paint = () => {
    // A doc from a provider Athena no longer has is left off: there's nothing to open it with or undo.
    const live = rows.filter((r) => documentsProvider(r.provider));
    el.hidden = !live.length;
    el.replaceChildren(
      ...live.map((r) => {
        const undone = !!r.undone_at;
        const p = documentsProvider(r.provider)!;
        const open = h("a", { class: "btn btn--soft btn--sm note-docs__open", href: r.url, target: "_blank", rel: "noopener noreferrer" }, p.openIn, icons.external());
        const undo = h("button", { class: "btn btn--ghost btn--sm", type: "button", disabled: busy.has(r.id) }, busy.has(r.id) ? "Undoing…" : "Undo") as HTMLButtonElement;
        undo.addEventListener("click", () => void runUndo(r));
        return h(
          "div",
          { class: `note-docs__row${undone ? " is-undone" : ""}` },
          brandLogo(r.provider, "sm"),
          h(
            "span",
            { class: "note-docs__text" },
            h("span", { class: "note-docs__title" }, `In ${p.label}`),
            h("span", { class: "note-docs__sub" }, undone ? p.undone : r.updated_at === r.created_at ? `Sent ${relativeTime(r.created_at)}` : `Updated ${relativeTime(r.updated_at)}`)
          ),
          undone ? null : open,
          undone ? null : undo
        );
      })
    );
  };

  async function refresh() {
    const id = current;
    if (!id || id.startsWith("local-")) {
      rows = [];
      paint();
      return;
    }
    try {
      const got = await loadExports(id);
      if (current !== id) return;
      // The newest per account, undone ones only until they're replaced.
      const seen = new Set<string>();
      rows = got.filter((r) => (seen.has(r.connector_id) ? false : (seen.add(r.connector_id), true)));
      paint();
    } catch {
      // Offline: the strip stays as it was.
    }
  }

  async function runUndo(r: DocumentExport) {
    busy.add(r.id);
    paint();
    try {
      const done = await undoDocument(r.id);
      rows = rows.map((x) => (x.id === r.id ? done : x));
      showToast(documentsProvider(r.provider)?.undoneToast ?? "Undone", { icon: "restore" });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't undo that. Try again.", { icon: "close" });
    } finally {
      busy.delete(r.id);
      paint();
    }
  }

  async function send(provider: DocumentProvider) {
    await opts.save();
    const id = opts.noteId();
    if (!id || id.startsWith("local-")) {
      showToast("Waiting for this note to sync. Try again in a moment.", { icon: "wifiOff" });
      return;
    }
    const accounts = await loadDocumentAccounts().catch(() => null);
    if (!accounts) {
      showToast("Sending needs a connection", { icon: "wifiOff" });
      return;
    }
    const p = documentsProvider(provider);
    const name = documentsName(provider);
    const account = accounts.find((a) => a.provider === provider);
    if (!p || !account) {
      showToast(p?.setup ?? `Add ${name} in Sources first`, { icon: "plug", action: { label: "Sources", run: () => (location.hash = "#/settings/accounts") } });
      return;
    }
    showToast(`Sending to ${name}…`, { icon: "send" });
    try {
      const r = await sendToDocuments(id, opts.title(), provider, account.id);
      current = id;
      await refresh();
      showToast(r.updated ? `Updated in ${name}` : `New ${p.noun} ${documentsWhere(p, account.parent_title)}`, {
        icon: "check",
        action: { label: "Open", run: () => window.open(r.export.url, "_blank", "noopener") },
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Couldn't send to ${name}`, { icon: "close" });
    }
  }

  return {
    el,
    show(noteId) {
      current = noteId;
      void refresh();
    },
    send,
  };
}
