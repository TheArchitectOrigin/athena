// Last.fm against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up scrobbles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

// One play per album and day: the hourly check hands each play over on its own, and media-sync folds them.
const scrobbles = [
  { artist: "The Invented Band", album: "A Made-Up Album", track: "First Song", date: "2026-11-11", time: "09:15", played_at: "2026-11-11T09:15:00Z" },
  { artist: "Nobody Real", track: "A Single", date: "2026-11-11", time: "20:40", played_at: "2026-11-11T20:40:00Z" },
];

test("Last.fm: scrobbles as listened entries folded by album, or by artist without one, under the contract", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ items: scrobbles }) });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.title]), [["listened", "A Made-Up Album"], ["listened", "Nobody Real"]]);
  assert.deepEqual(history.entries.map((e) => e.entry.external_id).sort(), recent.entries.map((e) => e.entry.external_id).sort(), "the history load and the check agree on ids");
});
