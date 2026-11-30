/**
 * Settings → Tags (#/settings/tags): the tags on the owner's notes, nested on
 * "/" as the Notes navigator shows them, each with how many notes carry it.
 * A tag's menu renames it on every note (to a tag that's already there, which
 * merges the two), shows its notes, or takes it off them. Tags under one,
 * like #ai/openai under #ai, go with it. Each change saves like a note edit,
 * offline too, and its toast offers Undo.
 *
 * A tag can have a colour (db/tag-colours.ts): none at first, then one from
 * the to-do palette. A tag under it takes it unless it has its own. Renaming
 * a tag takes its colour along; removing it drops the colour.
 *
 * Archived notes, and tags this device can't decrypt, are left as they are.
 *
 * Built with h() and text nodes: tags are the owner's words.
 */

import "../styles/folders.css";
import "../styles/tag-settings.css";
import "../styles/todo-contexts.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { openSheet } from "./sheet";
import { showToast } from "./toast";
import { confirmDialog } from "./confirm";
import { openContextMenu } from "./context-menu";
import { notesSnapshot, onNotes } from "../db/data";
import { updateNoteLocal } from "../db/sync";
import { plural } from "../lib/format";
import { cleanTag, removeTagColours, removeTagIn, renameTagColours, renameTagIn, renameTagProblem, tagTree, type TagNode } from "../lib/note-tree";
import { onTagColours, ownTagColour, setTagColour, setTagColours, TAG_COLOUR_NAMES, TAG_COLOURS, tagColour, tagColours, type TagColour } from "../db/tag-colours";
import { notesView } from "../lib/notes-view";
import { isEncryptedPlaceholder } from "../../../lib/encrypted";
import type { Note } from "../types";

/** Notes whose tags this device can read and change. */
const editable = (): Note[] => notesSnapshot().notes.filter((n) => !n.tags.some(isEncryptedPlaceholder));
const onNotesWords = (n: number) => `On ${n} ${plural(n, "note", "notes")}`;

interface Change {
  note: Note;
  tags: string[];
}

/**
 * Save each note's new tags, and the colours as they now fall, then offer
 * Undo, which puts every note's old tags and the old colours back.
 */
async function apply(changes: Change[], colours: Record<string, TagColour>, message: string, icon: "tag" | "trash"): Promise<void> {
  if (!changes.length) return void showToast("Nothing to change", { icon });
  const before = tagColours();
  try {
    for (const c of changes) await updateNoteLocal(c.note.id, { tags: c.tags }, c.note);
  } catch {
    return void showToast("Couldn't change every note. Try again.", { icon: "close" });
  }
  // The notes are changed either way; a colour that didn't save says so, and the tag shows without it.
  if (colours !== before) await setTagColours(colours).catch(() => showToast("Couldn't move the tag's colour", { icon: "wifiOff" }));
  showToast(message, {
    icon,
    action: {
      label: "Undo",
      run: () =>
        void (async () => {
          for (const c of changes) await updateNoteLocal(c.note.id, { tags: c.note.tags }, c.note);
          if (colours !== before) await setTagColours(before);
        })().catch(() => showToast("Couldn't put them back", { icon: "close" })),
    },
  });
}

function changesFor(edit: (tags: string[]) => string[] | null): Change[] {
  return editable().flatMap((note) => {
    const tags = edit(note.tags);
    return tags ? [{ note, tags }] : [];
  });
}

/** Rename a tag on every note; a name that's already a tag merges the two. */
function openRename(t: TagNode): void {
  const input = h("input", { class: "field folder-name__input", type: "text", value: t.path, maxlength: 100, placeholder: "Tag", "aria-label": "Tag name", autocomplete: "off", autocapitalize: "off", enterkeyhint: "done" }) as HTMLInputElement;
  const error = h("p", { class: "folder-name__error", role: "alert", hidden: true });
  const cancel = h("button", { class: "btn btn--soft", type: "button" }, "Cancel");
  const go = h("button", { class: "btn btn--primary", type: "button" }, "Rename") as HTMLButtonElement;
  const under = t.children.length ? ` Tags under it, like #${t.path}/${t.children[0].name}, move with it.` : "";
  const body = h(
    "form",
    { class: "folder-name" },
    h("p", { class: "folder-name__sub" }, `Changes #${t.path} on ${t.count} ${plural(t.count, "note", "notes")}. Use a tag you already have to merge the two.${under}`),
    input,
    error,
    h("div", { class: "folder-name__actions" }, cancel, go)
  ) as HTMLFormElement;
  const sheet = openSheet({ label: "Rename tag", title: "Rename tag", body });
  const paint = () => (go.disabled = !cleanTag(input.value));
  paint();
  input.addEventListener("input", () => {
    error.hidden = true;
    paint();
  });
  cancel.addEventListener("click", () => sheet.close());
  body.addEventListener("submit", (e) => {
    e.preventDefault();
    const problem = renameTagProblem(t.path, input.value);
    if (problem) {
      error.textContent = problem;
      error.hidden = false;
      return;
    }
    const to = cleanTag(input.value);
    const merging = to.toLowerCase() !== t.path.toLowerCase() && editable().some((n) => n.tags.some((x) => cleanTag(x).toLowerCase() === to.toLowerCase()));
    const changes = changesFor((tags) => renameTagIn(tags, t.path, to));
    sheet.close();
    const n = changes.length;
    void apply(changes, renameTagColours(tagColours(), t.path, to) as Record<string, TagColour>, merging ? `Merged #${t.path} into #${to} on ${n} ${plural(n, "note", "notes")}` : `Renamed #${t.path} to #${to}`, "tag");
  });
  go.addEventListener("click", () => body.requestSubmit());
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

/** Pick a tag's colour, or none. Saves on the tap and closes. */
function openColour(t: TagNode): void {
  const own = ownTagColour(t.path);
  const above = !own ? tagColour(t.path) : null;
  const pick = async (c: TagColour | null) => {
    sheet.close();
    if (c === own) return;
    try {
      await setTagColour(t.path, c);
    } catch {
      showToast("Couldn't save the colour. Try again.", { icon: "wifiOff" });
    }
  };
  const swatch = (c: TagColour | null) => {
    const name = c ? TAG_COLOUR_NAMES[c] : "No colour";
    const b = h(
      "button",
      { class: `ctx-swatch${c ? "" : " tag-colour__none"}`, type: "button", role: "radio", "data-colour": c ?? undefined, "aria-checked": String(c === own), "aria-label": name, title: name },
      c ? h("span", { class: "ctx-dot", "aria-hidden": "true" }) : icons.close()
    );
    b.addEventListener("click", () => void pick(c));
    return b;
  };
  const body = h(
    "div",
    { class: "tag-colour" },
    h("p", { class: "folder-name__sub" }, above ? `#${t.path} shows in ${TAG_COLOUR_NAMES[above].toLowerCase()}, from the tag above it. Pick its own, or leave it.` : t.children.length ? `Tags under #${t.path} take its colour unless they have their own.` : `How #${t.path} shows on notes and in Notes.`),
    h("div", { class: "ctx-swatches", role: "radiogroup", "aria-label": "Colour" }, swatch(null), ...TAG_COLOURS.map(swatch))
  );
  const sheet = openSheet({ label: `Colour for #${t.path}`, title: "Tag colour", body });
}

/** Ask, then take a tag (and the tags under it) off every note. The notes stay. */
async function remove(t: TagNode): Promise<void> {
  const ok = await confirmDialog({
    title: `Remove #${t.path}?`,
    body: `It comes off ${t.count} ${plural(t.count, "note", "notes")}. The notes stay.${t.children.length ? ` Tags under it, like #${t.path}/${t.children[0].name}, come off too.` : ""}`,
    confirmLabel: "Remove",
    danger: true,
  });
  if (!ok) return;
  const changes = changesFor((tags) => removeTagIn(tags, t.path));
  await apply(changes, removeTagColours(tagColours(), t.path) as Record<string, TagColour>, `Removed #${t.path} from ${changes.length} ${plural(changes.length, "note", "notes")}`, "trash");
}

/** "Blue", "Blue, from #ai", or "None". */
function colourWords(path: string): string {
  const own = ownTagColour(path);
  if (own) return TAG_COLOUR_NAMES[own];
  const c = tagColour(path);
  if (!c) return "None";
  const parts = path.split("/");
  for (let i = parts.length - 1; i > 0; i--) {
    const above = parts.slice(0, i).join("/");
    if (ownTagColour(above)) return `${TAG_COLOUR_NAMES[c]}, from #${above}`;
  }
  return TAG_COLOUR_NAMES[c];
}

export function tagSettingsSection(): { el: HTMLElement; destroy: () => void } {
  const list = h("div", { class: "card card--flush list settings__sub tag-settings__list" });
  const el = h(
    "section",
    { class: "settings__section", "aria-labelledby": "settings-tags" },
    h("h2", { class: "settings__heading", id: "settings-tags" }, icons.tag(), "Tags"),
    h("p", { class: "settings__lede" }, "The tags on your notes. Rename one to change it on every note, or give it the name of another to merge them. Tags under one, like #ai/openai under #ai, go with it."),
    list
  );

  function menu(anchor: HTMLElement, t: TagNode, by: "mouse" | "keyboard") {
    openContextMenu(
      {
        label: `#${t.path}`,
        groups: [
          [
            { id: "show", label: "Show notes", icon: "notes", run: () => (location.hash = `#/notes?tag=${encodeURIComponent(t.path)}`) },
            { id: "rename", label: "Rename or merge", icon: "pen", run: () => openRename(t) },
            { id: "colour", label: "Colour", icon: "contrast", hint: colourWords(t.path), run: () => openColour(t) },
          ],
          [{ id: "remove", label: "Remove from notes", icon: "trash", destructive: true, run: () => void remove(t) }],
        ],
      },
      { anchor, by }
    );
  }

  function rows(nodes: TagNode[], depth: number): HTMLElement[] {
    return nodes.flatMap((t) => {
      const b = h(
        "button",
        { class: "row settings__row tag-settings__row", type: "button", style: `--depth:${depth}`, "aria-haspopup": "menu", "aria-label": `#${t.path}, ${onNotesWords(t.count)}. Actions` },
        h("span", { class: `tile tile--sm${tagColour(t.path) ? " ctx-tile" : ""}`, "data-colour": tagColour(t.path) ?? undefined, "aria-hidden": "true" }, icons.tag()),
        h("span", { class: "row__body" }, h("span", { class: "row__title" }, depth ? t.name : `#${t.name}`), h("span", { class: "row__meta" }, onNotesWords(t.count), ownTagColour(t.path) ? ` · ${TAG_COLOUR_NAMES[ownTagColour(t.path)!]}` : "")),
        h("span", { class: "row__chevron", "aria-hidden": "true" }, icons.more())
      );
      b.addEventListener("click", (e) => menu(b, t, (e as MouseEvent).detail === 0 ? "keyboard" : "mouse"));
      return [b, ...rows(t.children, depth + 1)];
    });
  }

  function paint() {
    if (!notesSnapshot().loaded) return void list.replaceChildren(h("p", { class: "settings__empty" }, "Loading your tags…"));
    const tree = tagTree(editable(), notesView().tagOrder);
    list.replaceChildren(...(tree.length ? rows(tree, 0) : [h("p", { class: "settings__empty" }, "No tags yet. Add them on a note, and they show here.")]));
  }

  const off = onNotes(() => paint());
  const offColours = onTagColours(() => paint());
  paint();
  return {
    el,
    destroy: () => {
      off();
      offColours();
    },
  };
}
