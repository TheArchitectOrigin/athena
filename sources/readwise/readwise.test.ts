// Readwise against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up highlights.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const byDay: Record<string, unknown[]> = {
  "2026-11-11": [{ title: "A Made-Up Book", author: "An Invented Author", source: "Kindle", link: "https://readwise.io/bookreview/1", highlights_count: 3, highlights: [{ text: "A made-up sentence", note: "a made-up note" }] }],
  "2026-11-12": [{ title: "An Imaginary Essay", source: "Reader", highlights_count: 1 }],
};

test("Readwise: a highlight entry per book a day with the day's count, never a highlight's words, under the contract", async () => {
  const { recent } = await playsContract({
    manifest,
    server,
    tools: (_name, args) => (args.by === "added" ? { items: [{ title: "A Made-Up Book", highlights_count: 1 }], days: Object.keys(byDay) } : { items: byDay[String(args.date)] ?? [] }),
  });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.kind, e.entry.title, e.entry.count]), [
    ["2026-11-11", "highlight", "A Made-Up Book", 3],
    ["2026-11-12", "highlight", "An Imaginary Essay", undefined],
  ]);
  assert.ok(!/made-up sentence|made-up note/.test(JSON.stringify(recent)), "no highlight's words");
});
