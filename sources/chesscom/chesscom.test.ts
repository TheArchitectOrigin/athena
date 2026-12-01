// Chess.com against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up games.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const games: Record<string, unknown[]> = {
  "2026-11-11": [
    { date: "2026-11-11", time: "19:02", at: "2026-11-11T19:02:00Z", opponent: "made-up-opponent", opponent_rating: 1490, colour: "white", result: "win", time_control: "5+3", speed: "blitz", rated: true, rating_after: 1512, link: "https://www.chess.com/game/live/g1" },
    { date: "2026-11-11", time: "19:20", at: "2026-11-11T19:20:00Z", opponent: "another-invented-player", colour: "black", result: "loss", time_control: "5+3", speed: "blitz", rated: true, rating_after: 1504, link: "https://www.chess.com/game/live/g2" },
  ],
};

test("Chess.com: one chess entry a day with the day's line and no opponent, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (_name, args) => ({ items: games[String(args.date)] ?? [] }) });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.kind, e.entry.external_id, e.entry.count]), [["2026-11-11", "chess", "chess:2026-11-11", 2]]);
  assert.ok(!/made-up-opponent|another-invented-player/.test(JSON.stringify(recent)), "no opponent reaches an entry");
});
