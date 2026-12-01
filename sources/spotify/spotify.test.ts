// Spotify against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up plays and saves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const answers: Record<string, unknown> = {
  // Two plays of one album on one day: one entry, as media-sync folds them.
  recently_played: { items: [{ artist: "The Invented Band", album: "A Made-Up Album", track: "First Song", played_at: "2026-11-11T21:10:00Z" }, { artist: "The Invented Band", album: "A Made-Up Album", track: "Second Song", played_at: "2026-11-11T21:14:00Z" }] },
  saved_tracks: { items: [{ track: "A Pretend Single", artist: "Nobody Real", saved_date: "2026-11-11", link: "https://open.spotify.com/track/madeuptrack1" }] },
  saved_albums: { items: [{ album: "Imaginary Sessions", artist: "An Imaginary Trio", saved_date: "2026-11-12", link: "https://open.spotify.com/album/madeupalbum1" }] },
};

test("Spotify: plays as listened entries, liked songs and saved albums as saved, under the contract", async () => {
  // The playlists stream saves Music's playlists, not Day entries, and needs the database: left out here.
  const { recent, history } = await playsContract({ manifest, server, tools: (name) => answers[name] ?? { items: [] }, skipHistory: ["playlists"] });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.title, e.entry.note]), [
    ["listened", "A Made-Up Album", undefined],
    ["saved", "A Pretend Single", "liked song"],
    ["saved", "Imaginary Sessions", "saved album"],
  ]);
  assert.deepEqual(history.entries.map((e) => e.entry.external_id), ["saved:tracks:madeuptrack1", "saved:albums:madeupalbum1"]);
});
