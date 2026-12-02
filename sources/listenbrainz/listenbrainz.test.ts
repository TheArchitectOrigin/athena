// ListenBrainz against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up listens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const listens = [
  { artist: "The Invented Band", album: "A Made-Up Album", track: "First Song", date: "2026-11-11", time: "08:05", played_at: "2026-11-11T08:05:00Z" },
  { artist: "An Imaginary Trio", album: "Pretend Sessions", track: "Opening", date: "2026-11-11", time: "18:30", played_at: "2026-11-11T18:30:00Z" },
];

test("ListenBrainz: listens as listened entries under the Last.fm fold, with the same ids from the check and the history load", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ items: listens }) });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.source]), [["listened", "listenbrainz"], ["listened", "listenbrainz"]]);
  assert.deepEqual(history.entries.map((e) => e.entry.external_id).sort(), recent.entries.map((e) => e.entry.external_id).sort());
});
