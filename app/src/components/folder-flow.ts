/**
 * File notes here: a folder's menu makes a flow that files new notes into it as they arrive (lib/note-events.ts,
 * the file_note tool). Which notes: the ones from a source (meetings by default when the folder is about them), the
 * ones with a tag, or the ones about something, which Athena decides with a small AI model (a Check's `about`).
 *
 * It's an ordinary flow, on from the start: Flows shows it, and every part can be changed there. Notes already in
 * a folder stay where they are, and filing undoes from What Ask did.
 *
 * Built with h() and text nodes: folder names, tags and what notes are about are the owner's words.
 */

import { h } from "../lib/dom";
import { openSheet, afterSheetClosed } from "./sheet";
import { showToast } from "./toast";
import { createFlow } from "../db/flows";
import { foldersSnapshot } from "../db/folders";
import { folderPath, type NoteFolder } from "../../../lib/note-folder-rules";
import { newNoteWords } from "../../../lib/note-from";
import type { FlowStep, FlowTrigger } from "../../../lib/flow-types";

type Which = { kind: "from"; from: string } | { kind: "tag" } | { kind: "about" };

/** Which notes, as the sheet lists them: meetings first, then what's decided by words, then each other source. */
const WHICH: ReadonlyArray<{ id: string; label: string; which: Which }> = [
  { id: "from:calendar-meetings", label: "Notes from meetings", which: { kind: "from", from: "calendar-meetings" } },
  { id: "about", label: "Notes about something", which: { kind: "about" } },
  { id: "tag", label: "Notes with a tag", which: { kind: "tag" } },
  ...(
    [
      ["manual", "Notes you write"],
      ["assistant", "Notes the assistant writes"],
      ["briefing", "Briefings"],
      ["email-digest", "Email digests"],
      ["work-activity", "Work activity notes"],
      ["life-log", "Life log notes"],
      ["finance", "Finance notes"],
      ["shortcut", "Notes from Shortcuts"],
    ] as const
  ).map(([from, label]) => ({ id: `from:${from}`, label, which: { kind: "from", from } as Which })),
];

/** The flow: when a note arrives (from a source, with a tag, or any), file it here; for "about", check first. Pure. */
export function filingFlow(f: Pick<NoteFolder, "id" | "name">, path: string, which: Which, words: string): { name: string; trigger: FlowTrigger; steps: FlowStep[] } {
  const item = { from: "trigger", key: "item" };
  const file: FlowStep = { id: "file", title: null, kind: "tool", tool: "file_note", input: { note_id: [item], folder: [path] }, go: "auto", gives: [] };
  const name = `File into ${f.name}`.slice(0, 60);
  if (which.kind === "from") return { name, trigger: { kind: "event", event: { source: "note", from: which.from } }, steps: [file] };
  if (which.kind === "tag") return { name, trigger: { kind: "event", event: { source: "note", from: "any", tag: words.replace(/^#/, "").trim() } }, steps: [file] };
  const check: FlowStep = { id: "about", title: null, kind: "check", condition: { left: item, op: "about", right: words.trim() }, yes: [file], no: [] };
  return { name, trigger: { kind: "event", event: { source: "note", from: "any" } }, steps: [check] };
}

export function openFolderFlow(f: NoteFolder, opts: { openFlow: (id: string) => void }): void {
  const path = folderPath(foldersSnapshot(), f.id) || f.name;
  // A folder about meetings starts with them; any other starts with "about", its own name filled in.
  const meetings = /meeting/i.test(f.name);
  let choice = meetings ? "from:calendar-meetings" : "about";
  const which = h("select", { class: "field", id: "folder-flow-which", "aria-label": "Which notes" }) as HTMLSelectElement;
  for (const w of WHICH) which.append(h("option", { value: w.id }, w.label));
  which.value = choice;

  const tag = h("input", { class: "field", type: "text", maxlength: 40, placeholder: "design", id: "folder-flow-tag", autocomplete: "off" }) as HTMLInputElement;
  const about = h("input", { class: "field", type: "text", maxlength: 120, placeholder: "a meeting", id: "folder-flow-about", autocomplete: "off" }) as HTMLInputElement;
  about.value = meetings ? "" : f.name.toLowerCase();
  const tagRow = h("div", { class: "folder-flow__group" }, h("label", { class: "field-label", for: "folder-flow-tag" }, "Tag"), tag);
  const aboutRow = h(
    "div",
    { class: "folder-flow__group" },
    h("label", { class: "field-label", for: "folder-flow-about" }, "About"),
    about,
    h("p", { class: "form__hint" }, "Athena reads each new note and decides, with a small AI model.")
  );
  const sentence = h("p", { class: "folder-flow__sentence", "aria-live": "polite" });
  const error = h("p", { class: "form__error", role: "alert", hidden: true });
  const cta = h("button", { class: "btn btn--primary btn--block", type: "button" }, "Start filing");

  const picked = (): Which => WHICH.find((w) => w.id === choice)!.which;
  const paint = () => {
    const w = picked();
    tagRow.hidden = w.kind !== "tag";
    aboutRow.hidden = w.kind !== "about";
    const when =
      w.kind === "from" ? newNoteWords({ from: w.from }) : w.kind === "tag" ? newNoteWords({ from: "any", tag: tag.value.trim() || undefined }) : `a note about ${about.value.trim() || "…"} is added`;
    sentence.textContent = `When ${when}, Athena files it in ${path}.`;
    error.hidden = true;
  };
  which.addEventListener("change", () => ((choice = which.value), paint()));
  tag.addEventListener("input", paint);
  about.addEventListener("input", paint);

  const body = h(
    "div",
    { class: "folder-flow" },
    h("p", { class: "folder-flow__lede" }, "New notes go here as they arrive. Notes already in a folder stay where they are."),
    h("div", { class: "folder-flow__group" }, h("label", { class: "field-label", for: "folder-flow-which" }, "Which notes"), which),
    tagRow,
    aboutRow,
    sentence,
    error,
    cta
  );
  paint();
  const sheet = openSheet({ label: `File notes in ${f.name}`, title: `File notes in ${f.name}`, body });

  let busy = false;
  cta.addEventListener("click", async () => {
    if (busy) return;
    const w = picked();
    const words = w.kind === "tag" ? tag.value.trim() : w.kind === "about" ? about.value.trim() : "";
    if (w.kind !== "from" && !words) {
      error.textContent = w.kind === "tag" ? "Say which tag." : "Say what the notes are about.";
      error.hidden = false;
      (w.kind === "tag" ? tag : about).focus();
      return;
    }
    busy = true;
    cta.disabled = true;
    try {
      const made = await createFlow({ ...filingFlow(f, path, w, words), paused: false, origin: "owner" });
      sheet.close();
      await afterSheetClosed();
      showToast(`New notes will go in ${f.name}`, { icon: "folder", action: { label: "See the flow", run: () => opts.openFlow(made.id) } });
    } catch (e) {
      busy = false;
      cta.disabled = false;
      error.textContent = e instanceof Error && e.message ? e.message : "Couldn't make it. Try again.";
      error.hidden = false;
    }
  });
}
