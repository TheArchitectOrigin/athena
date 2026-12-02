// Lichess's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake } from "../../netlify/lib/connectors/recent-test-kit";
import { lichessRecent } from "./recent";

test("Lichess: each day the cursor touches, one entry with the count and the line; no opponent anywhere", async () => {
  const g = (date: string, result: string, opponent: string) => ({ date, time: "20:00", at: `${date}T20:00:00Z`, opponent, opponent_rating: 1600, colour: "white", result, speed: "blitz", rating_after: 1520, link: "https://lichess.org/abc" });
  const acct = fake((_n, a) => ({ items: a.date === "2026-11-11" ? [g("2026-11-11", "win", "MagnusFan"), g("2026-11-11", "loss", "Rival99")] : [] }));
  const r = await all(lichessRecent, acct)[0].read(Date.parse("2026-11-11T22:00:00Z"), ctx());
  assert.deepEqual(acct.calls.map((c) => c.args.date), ["2026-11-11", "2026-11-12"]);
  assert.deepEqual(r.entries, [{ date: "2026-11-11", entry: { kind: "chess", source: "lichess", external_id: "chess:2026-11-11", title: "Chess on Lichess", count: 2, note: "Chess: 2 games, 1 win, rating 1520" } }]);
  assert.ok(!/MagnusFan|Rival99/.test(JSON.stringify(r)));
});
