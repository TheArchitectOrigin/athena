// Letterboxd against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on a made-up diary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const diary = [
  { title: "A Made-Up Film", year: 2019, watched_on: "2026-11-11", rating: "★★★★", link: "https://letterboxd.com/kit-member/film/a-made-up-film/" },
  { title: "Another Invented Picture", year: 2003, watched_on: "2026-11-11", rewatch: true, link: "https://letterboxd.com/kit-member/film/another-invented-picture/" },
];

test("Letterboxd: diary entries as watched, each film done for Watch & read with its stars, under the contracts", async () => {
  const { recent, history } = await playsContract({ manifest, server, tools: () => ({ films: diary }) });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.note]), [["watched", undefined], ["watched", "rewatch"]]);
  assert.deepEqual(recent.watchRead.map((w) => [w.kind, w.status, w.rating]), [["film", "done", "★★★★"], ["film", "done", undefined]]);
  assert.equal(history.watchRead.length, 2);
});
