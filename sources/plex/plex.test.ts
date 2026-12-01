// Plex against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on made-up history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const film = { kind: "film", id: "f1", title: "A Made-Up Film", year: 2020, date: "2026-11-11", link: "https://app.plex.tv/desktop/#!/server/x/details?key=f1" };
const episode = { kind: "episode", show: "A Made-Up Show", show_id: "s1", season: 1, episode: 2, title: "Second", date: "2026-11-11", link: "https://app.plex.tv/desktop/#!/server/x/details?key=e2" };

test("Plex: watch history as watched entries, films and shows for Watch & read, under the contracts", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ items: [film, episode] }) });
  assert.deepEqual(recent.entries.map((e) => e.entry.kind), ["watched", "watched"]);
  assert.deepEqual(recent.watchRead.map((w) => [w.kind, w.status]), [["film", "done"], ["tv", "reading"]]);
  assert.ok(history.entries.length, "the history load reads the same rows");
});
