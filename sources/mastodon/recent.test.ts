// Mastodon's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake } from "../../netlify/lib/connectors/recent-test-kit";
import { mastodonRecent } from "./recent";

test("Mastodon: each day from the cursor is read whole with date", async () => {
  const acct = fake((_n, a) => ({ items: a.date === "2026-11-12" ? [{ kind: "post", text: "Hello", link: "https://mastodon.social/@me/1", favourites: 2 }] : [] }));
  const r = await all(mastodonRecent, acct)[0].read(Date.parse("2026-11-11T23:30:00Z"), ctx());
  assert.deepEqual(acct.calls.map((c) => c.args), [{ date: "2026-11-11" }, { date: "2026-11-12" }]);
  assert.deepEqual(r.entries, [{ date: "2026-11-12", entry: { kind: "posted", source: "mastodon", external_id: "https://mastodon.social/@me/1", title: "Hello", url: "https://mastodon.social/@me/1" } }]);
});
