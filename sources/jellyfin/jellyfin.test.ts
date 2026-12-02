// Jellyfin against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on made-up history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const film = { kind: "film", id: "f1", title: "A Made-Up Film", year: 2021, date: "2026-11-11", link: "https://jellyfin.example.com/web/#/details?id=f1" };
const episode = { kind: "episode", show: "A Made-Up Show", show_id: "s1", season: 2, episode: 3, title: "Third", date: "2026-11-11", link: "https://jellyfin.example.com/web/#/details?id=e3" };

test("Jellyfin: watch history as watched entries, films and shows for Watch & read, under the contracts", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ items: [film, episode] }), connector: { url: "https://jellyfin.example.com" } });
  assert.deepEqual(recent.entries.map((e) => e.entry.kind), ["watched", "watched"]);
  assert.deepEqual(recent.watchRead.map((w) => [w.kind, w.status]), [["film", "done"], ["tv", "reading"]]);
  assert.equal(history.entries.length, 2, "the history load reads the same rows");
});
