// Trakt against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on made-up history.
// Trakt reads api.trakt.tv through its own session (trakt-api.ts), so the kit answers its requests, not tools.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const film = { title: "A Made-Up Film", year: 2018, ids: { trakt: 900001, slug: "a-made-up-film-2018" } };
const show = { title: "A Made-Up Show", year: 2022, ids: { trakt: 900002, slug: "a-made-up-show" } };
const later = { title: "An Invented Thriller", year: 2025, ids: { trakt: 900003, slug: "an-invented-thriller-2025" } };

const routes: Record<string, unknown> = {
  "/users/settings": { user: { username: "kit-member", ids: { slug: "kit-member" } } },
  "/users/kit-member/history/": [
    { id: 5001, type: "movie", watched_at: "2026-11-11T20:30:00.000Z", movie: film },
    { id: 5002, type: "episode", watched_at: "2026-11-11T21:45:00.000Z", show, episode: { season: 1, number: 4, title: "Fourth" } },
  ],
  "/users/kit-member/ratings/": [{ type: "movie", rated_at: "2026-11-11T22:00:00.000Z", rating: 8, movie: film }],
  "/users/kit-member/watchlist/movie,show/added": [{ type: "movie", listed_at: "2026-11-12T08:00:00.000Z", movie: later }],
  "/sync/playback": [{ id: 7001, type: "episode", progress: 40, paused_at: "2026-11-12T07:30:00.000Z", show, episode: { season: 1, number: 5, title: "Fifth" } }],
};
const secrets = { ownClient: { client_id: "kit-app" }, tokens: { access_token: "kit" } };

test("Trakt: watches as watched entries, the watchlist as saved, ratings and titles for Watch & read, under the contracts", async () => {
  const { recent, history } = await playsContract({ manifest, server, secrets, fetch: (url) => routes[url.pathname] ?? [], refusal: 401 });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.external_id]), [
    ["watched", "history:5001"],
    ["watched", "history:5002"],
    ["saved", "watchlist:movie:900003"],
    ["watched", "progress:7001"],
  ]);
  assert.equal(recent.entries.find((e) => e.entry.external_id === "progress:7001")?.entry.note, "started, paused at 40%");
  assert.deepEqual(history.watchRead.map((w) => [w.kind, w.title, w.status, w.rating]), [
    ["film", "A Made-Up Film", "done", undefined],
    ["tv", "A Made-Up Show", "reading", undefined],
    ["film", "A Made-Up Film", "done", 8],
    ["film", "An Invented Thriller", "queued", undefined],
  ]);
});
