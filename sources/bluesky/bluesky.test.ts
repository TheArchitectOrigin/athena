// Bluesky against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up posts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const posts: Record<string, unknown[]> = {
  "2026-11-11": [
    { text: "A made-up thought about https://example.com and @someone.example.com", link: "https://bsky.app/profile/kit.example.com/post/p1", likes: 3 },
    { kind: "reply", text: "An invented answer", link: "https://bsky.app/profile/kit.example.com/post/p2", likes: 0 },
  ],
  // A busy day: one count entry and the three most liked.
  "2026-11-12": Array.from({ length: 12 }, (_, i) => ({ text: `Made-up post ${i + 1}`, link: `https://bsky.app/profile/kit.example.com/post/q${i + 1}`, likes: i })),
};

test("Bluesky: the owner's posts as posted entries, a busy day as a count and the most liked, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (_name, args) => ({ items: posts[String(args.date)] ?? [] }) });
  const day = (d: string) => recent.entries.filter((e) => e.date === d).map((e) => e.entry);
  assert.deepEqual(day("2026-11-11").map((e) => e.title), ["A made-up thought about and", "Replied: An invented answer"]);
  assert.deepEqual(day("2026-11-12").map((e) => [e.external_id.startsWith("posts:") ? "count" : "post", e.count]), [["count", 12], ["post", undefined], ["post", undefined], ["post", undefined]]);
  assert.ok(recent.entries.every((e) => e.entry.kind === "posted"));
});
