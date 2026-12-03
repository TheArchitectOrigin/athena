import { test } from "node:test";
import assert from "node:assert/strict";
import { VIA } from "./provenance";
import { PROVENANCE_KINDS, VIA_AFTER, countsSentence, kindCount, provenanceText, sortCounts } from "./provenance-words";

const monzo = { id: "monzo", key: "monzo", label: "Monzo" };
const gmail = { id: "gmail", key: "gmail", label: "Gmail" };

test("an item's line names the account first, then the source, then how it arrived", () => {
  assert.equal(provenanceText({ via: "sync", source: monzo, account: null }), "From Monzo · synced");
  assert.equal(provenanceText({ via: "email", source: gmail, account: { id: "a", name: "Work Gmail", label: "work", provider: "gmail" } }), "From Work Gmail · email");
  assert.equal(provenanceText({ via: null, source: monzo, account: null }), "From Monzo");
});

test("with no source, only a way in that means something gets a line", () => {
  assert.equal(provenanceText({ via: "manual", source: null, account: null }), "Added by hand");
  assert.equal(provenanceText({ via: "extension", source: null, account: null }), "Saved from the browser extension");
  assert.equal(provenanceText({ via: "sync", source: null, account: null }), null);
  assert.equal(provenanceText({ via: null, source: null, account: null }), null);
  assert.equal(provenanceText(null), null);
});

test("every way in has words", () => {
  for (const v of VIA) assert.ok(VIA_AFTER[v], v);
});

test("counts read biggest first, in a sentence", () => {
  const counts = [
    { kind: "todo", count: 3 },
    { kind: "note", count: 34 },
    { kind: "event", count: 12 },
    { kind: "saved", count: 0 },
    { kind: "person", count: 2 },
  ];
  assert.deepEqual(sortCounts(counts).map((c) => c.kind), ["note", "event", "todo", "person"]);
  assert.equal(countsSentence(counts), "34 notes, 12 events, 3 to-dos and 2 more");
  assert.equal(countsSentence([{ kind: "note", count: 1 }]), "1 note");
  assert.equal(countsSentence([]), "Nothing yet");
  assert.equal(kindCount("day", 1200), "1,200 entries in Days");
});

test("kinds are unique", () => {
  assert.equal(new Set(PROVENANCE_KINDS.map((k) => k.kind)).size, PROVENANCE_KINDS.length);
});
