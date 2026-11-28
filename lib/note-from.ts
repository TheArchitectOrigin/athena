/**
 * Where a new note can come from, for the "A note is added" trigger (EventFilter.from), named the way Notes
 * names its sources, and the trigger in words. Pure, with no imports beyond types, so the app can use it too.
 */
import type { EventFilter } from "./team-types";

/** The sources a note trigger offers, as Notes groups them. A collection's own label ("-work") doesn't matter. */
/** `name` as Notes shows it; `phrase` for a sentence, "a note from a meeting". */
export const NOTE_FROM: ReadonlyArray<{ from: string; name: string; phrase: string }> = [
  { from: "manual", name: "You", phrase: "you" },
  { from: "calendar-meetings", name: "Meetings", phrase: "a meeting" },
  { from: "assistant", name: "Assistant", phrase: "the assistant" },
  { from: "briefing", name: "Briefings", phrase: "a briefing" },
  { from: "email-digest", name: "Email digest", phrase: "the email digest" },
  { from: "work-activity", name: "Work activity", phrase: "work activity" },
  { from: "life-log", name: "Life log", phrase: "the life log" },
  { from: "finance", name: "Finance", phrase: "Finance" },
  { from: "shortcut", name: "Shortcuts", phrase: "a Shortcut" },
];

const words = (s: string) => {
  const t = s.replace(/[-_]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const known = (from: string) => {
  const key = from.trim().toLowerCase();
  return NOTE_FROM.find((s) => key === s.from || key.startsWith(`${s.from}-`));
};

/** "Meetings" for "calendar-meetings" (and "calendar-meetings-work"); a source this list doesn't know, in words. */
export function noteFromName(from: string): string {
  return known(from)?.name ?? words(from.trim().toLowerCase());
}

/**
 * A note trigger in words, without "When": "a note is added", "you add a note", "a note from Meetings is added",
 * "a note from Meetings tagged #design is added". Null for the older "You tag a note" (no `from`), which each
 * caller words as it always has.
 */
export function newNoteWords(e: Pick<EventFilter, "from" | "tag">): string | null {
  if (!e.from) return null;
  const from = e.from.trim().toLowerCase();
  const tag = e.tag?.trim() ? ` tagged #${e.tag.trim().replace(/^#/, "")}` : "";
  if (from === "manual") return `you add a note${tag}`;
  if (from === "any") return `a note${tag} is added`;
  return `a note from ${known(from)?.phrase ?? noteFromName(from)}${tag} is added`;
}
