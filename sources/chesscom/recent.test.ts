// Chess.com's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake, NOW } from "../../netlify/lib/connectors/recent-test-kit";
import { chesscomRecent } from "./recent";

test("Chess.com: one entry a day, named for the site", async () => {
  const g = (date: string, result: string, opponent: string) => ({ date, time: "20:00", at: `${date}T20:00:00Z`, opponent, opponent_rating: 1600, colour: "white", result, speed: "blitz", rating_after: 1520, link: "https://www.chess.com/game/live/1" });
  const c = await all(chesscomRecent, fake(() => ({ items: [g("2026-11-12", "draw", "x")] })))[0].read(NOW - 3600_000, ctx());
  assert.equal(c.entries[0].entry.title, "Chess on Chess.com");
});
