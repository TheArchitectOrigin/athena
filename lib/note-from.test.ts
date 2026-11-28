import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesFilter } from "./team-triggers";
import { newNoteWords, noteFromName } from "./note-from";
import { eventWords } from "./team-run";

const note = (facets: Record<string, unknown>) => ({ kind: "note" as const, facets: facets as Record<string, string | boolean | string[]> });

test("a trigger with no from is still You tag a note: tagged, by you or an agent", () => {
  const f = { source: "note" as const, tag: "" };
  assert.equal(matchesFilter(f, note({ tags: ["trip"], by: "you" })), true);
  assert.equal(matchesFilter(f, note({ tags: ["trip"] })), true, "an event from before by was kept");
  assert.equal(matchesFilter(f, note({ tags: ["trip"], by: "agent" })), true);
  assert.equal(matchesFilter(f, note({ tags: [], by: "you" })), false);
  assert.equal(matchesFilter(f, note({ tags: ["briefing"], by: "athena", from: "briefing" })), false);
  assert.equal(matchesFilter({ source: "note", tag: "trip" }, note({ tags: ["other"], by: "you" })), false);
});

test("A note is added: any note, or the ones from one source", () => {
  assert.equal(matchesFilter({ source: "note", from: "any" }, note({ tags: [], by: "athena", from: "briefing" })), true);
  const meetings = { source: "note" as const, from: "calendar-meetings" };
  assert.equal(matchesFilter(meetings, note({ by: "athena", from: "calendar-meetings" })), true);
  assert.equal(matchesFilter(meetings, note({ by: "athena", from: "calendar-meetings-work" })), true, "a collection's own label");
  assert.equal(matchesFilter(meetings, note({ by: "athena", from: "calendar-meetingsx" })), false);
  assert.equal(matchesFilter(meetings, note({ by: "you", from: "manual" })), false);
  assert.equal(matchesFilter({ source: "note", from: "manual", tag: "idea" }, note({ by: "you", from: "manual", tags: ["Idea"] })), true);
  assert.equal(matchesFilter({ source: "note", from: "manual", tag: "idea" }, note({ by: "you", from: "manual", tags: [] })), false);
  assert.equal(matchesFilter({ source: "note", from: "any", match: "standup" }, note({ from: "manual", title: "Weekly standup" })), true);
});

test("the trigger in words", () => {
  assert.equal(newNoteWords({ from: "any" }), "a note is added");
  assert.equal(newNoteWords({ from: "manual" }), "you add a note");
  assert.equal(newNoteWords({ from: "calendar-meetings", tag: "#design" }), "a note from a meeting tagged #design is added");
  assert.equal(newNoteWords({ from: "granola" }), "a note from Granola is added");
  assert.equal(newNoteWords({ tag: "trip" }), null);
  assert.equal(noteFromName("email-digest-personal"), "Email digest");
  assert.equal(noteFromName("granola"), "Granola");
  assert.equal(eventWords({ source: "note", from: "calendar-meetings" }), "when a note from a meeting is added");
  assert.equal(eventWords({ source: "note", tag: "trip" }), "when a note tagged #trip is made");
});
