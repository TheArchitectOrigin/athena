// Run: npx tsx --test sources/spotify/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { spotifyImporter } from "./importer";

// A made-up extended streaming history: invented albums and artists.
const play = (ts: string, track: string, artist: string, album: string | null, ms = 200_000) => ({
  ts,
  ms_played: ms,
  master_metadata_track_name: track,
  master_metadata_album_artist_name: artist,
  master_metadata_album_album_name: album,
  spotify_track_uri: `spotify:track:${track.replace(/\W/g, "")}`,
  skipped: false,
});
const history = [
  play("2026-07-03T07:10:00Z", "Low Tide", "Mara Vell", "Tidal Hours"),
  play("2026-07-03T07:14:00Z", "Glass Hours", "Mara Vell", "Tidal Hours"),
  play("2026-07-03T19:40:00Z", "Northwind", "Mara Vell", "Tidal Hours", 260_000),
  play("2026-07-03T23:30:00Z", "Undertow", "Ostra", "Amber Signals"), // 00:30 on the 4th in London
  play("2026-07-03T20:00:00Z", "A skip", "Ostra", "Amber Signals", 9_000),
];

test("Spotify's streaming history: one listened entry per album a day, in the owner's zone", async () => {
  const { days, records } = await importerContract({ manifest, importer: spotifyImporter, files: [{ name: "Streaming_History_Audio_2026_0.json", text: JSON.stringify(history) }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  assert.deepEqual(days.map((d) => d.day), ["2026-07-03", "2026-07-04"]);
  assert.deepEqual(records[0].entries?.map((e) => e.title), ["Tidal Hours"]);
  assert.equal(records[0].entries?.[0].count, 3);
});
