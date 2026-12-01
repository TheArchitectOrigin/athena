// Reddit against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up posts and comments.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const answers: Record<string, unknown[]> = {
  my_posts: [
    { kind: "post", date: "2026-11-11", time: "10:00", community: "r/madeupcommunity", title: "A made-up question", link: "https://www.reddit.com/r/madeupcommunity/comments/abc1/" },
    { kind: "post", date: "2026-11-11", time: "11:00", community: "r/invented", nsfw: true, title: "Never shown", link: "https://www.reddit.com/r/invented/comments/abc2/" },
  ],
  my_comments: [{ kind: "comment", date: "2026-11-12", time: "09:00", community: "r/madeupcommunity", on: "Someone's invented thread", text: "Never shown either", link: "https://www.reddit.com/r/madeupcommunity/comments/abc3/_/c1/" }],
  // Saved and upvoted have no dates: the first check only remembers what's there.
  my_saved: [{ kind: "post", community: "r/madeupcommunity", title: "A saved made-up post", link: "https://www.reddit.com/r/madeupcommunity/comments/abc4/" }],
  my_upvoted: [],
};

test("Reddit: the owner's posts and comments as posted entries, nsfw as the community alone, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (name) => ({ items: answers[name] ?? [] }) });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.kind, e.entry.title, e.entry.note]), [
    ["2026-11-11", "posted", "A made-up question", undefined],
    ["2026-11-11", "posted", "Posted in r/invented", undefined],
    ["2026-11-12", "posted", "Someone's invented thread", "comment"],
  ]);
  assert.ok(!/Never shown/.test(JSON.stringify(recent)), "nsfw titles and comment text stay out");
});
