// YouTube against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on a made-up channel.
// YouTube reads the Data API through its own session (youtube-direct.ts), so the kit answers its requests, not tools.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const video = (id: string, title: string, at: string) => ({ snippet: { title, publishedAt: at, videoOwnerChannelTitle: "An Invented Channel", resourceId: { videoId: id } }, contentDetails: { videoId: id } });

const playlistItems: Record<string, unknown> = {
  "LLkit": { items: [video("madeup00001", "A Made-Up Video", "2026-11-11T19:00:00Z"), { snippet: { title: "Deleted video", publishedAt: "2026-11-11T18:00:00Z" }, contentDetails: { videoId: "gone0000001" } }] },
  "PLkit-later": { items: [video("madeup00002", "An Imaginary Lecture", "2026-11-12T07:00:00Z")] },
};
const routes: Record<string, (u: URL) => unknown> = {
  "/youtube/v3/channels": () => ({ items: [{ id: "UCkit", contentDetails: { relatedPlaylists: { likes: "LLkit" } } }] }),
  "/youtube/v3/playlists": () => ({ items: [{ id: "PLkit-later", snippet: { title: "Watch later, made up" } }] }),
  "/youtube/v3/playlistItems": (u) => playlistItems[u.searchParams.get("playlistId") ?? ""] ?? { items: [] },
  "/youtube/v3/subscriptions": () => ({ items: [{ snippet: { title: "A Pretend Channel", publishedAt: "2026-11-11T12:00:00Z", resourceId: { channelId: "UCpretend01" } } }] }),
};
const secrets = { ownClient: { client_id: "kit.apps.example.com" }, tokens: { access_token: "kit" } };

test("YouTube: likes, playlist adds and subscriptions as saved entries, videos for Watch & read, under the contracts", async () => {
  const { recent, history } = await playsContract({ manifest, server, secrets, fetch: (url) => routes[url.pathname]?.(url) ?? {} });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.external_id, e.entry.note]), [
    ["saved", "like:madeup00001", "liked"],
    ["saved", "playlist:PLkit-later:madeup00002", "added to Watch later, made up"],
    ["saved", "sub:UCpretend01", "subscribed"],
  ]);
  assert.deepEqual(history.watchRead.map((w) => [w.kind, w.status, w.list]), [["video", "done", undefined], ["video", "queued", "Watch later, made up"]]);
  assert.ok(!JSON.stringify(history).includes("gone0000001"), "a deleted video writes nothing");
});
