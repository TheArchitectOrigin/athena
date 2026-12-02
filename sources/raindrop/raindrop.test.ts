// Raindrop.io against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up bookmarks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const bookmarks = [
  { id: "101", title: "A Made-Up Article", link: "https://news.example.com/a-made-up-article", site: "news.example.com", collection: "Reading", saved_on: "2026-11-11" },
  { id: "102", title: "An Invented Recipe", link: "https://food.example.com/invented-recipe", site: "food.example.com", saved_on: "2026-11-12" },
];

test("Raindrop.io: bookmarks as saved entries on the day saved, the collection as the note, under the contract", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ items: bookmarks }) });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.kind, e.entry.external_id, e.entry.note]), [
    ["2026-11-11", "saved", "raindrop:101", "Reading"],
    ["2026-11-12", "saved", "raindrop:102", undefined],
  ]);
  assert.equal(history.entries.length, 2, "the history load reads the same bookmarks");
});
