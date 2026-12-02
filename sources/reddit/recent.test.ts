// Reddit's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake, titles } from "../../netlify/lib/connectors/recent-test-kit";
import { redditPosted, redditRecent, redditSaved } from "./recent";

type Row = Record<string, unknown>;

test("Reddit: posts and comments by their link, never anyone's text; nsfw and private communities by name only", () => {
  assert.deepEqual(redditPosted({ kind: "post", community: "r/cycling", title: "My first century", link: "https://www.reddit.com/r/cycling/comments/a1/", date: "2026-11-12", text: "the owner's own" }), {
    date: "2026-11-12",
    entry: { kind: "posted", source: "reddit", external_id: "https://www.reddit.com/r/cycling/comments/a1/", title: "My first century", subtitle: "r/cycling", url: "https://www.reddit.com/r/cycling/comments/a1/" },
  });
  const comment = redditPosted({ kind: "comment", community: "r/books", on: "What are you reading?", text: "a long reply", link: "https://www.reddit.com/r/books/comments/b2/x/c3/", date: "2026-11-12" })!;
  assert.deepEqual([comment.entry.title, comment.entry.note], ["What are you reading?", "comment"]);
  assert.ok(!JSON.stringify(comment).includes("a long reply"));
  assert.deepEqual(redditPosted({ kind: "post", community: "r/x", title: "Spicy", link: "https://www.reddit.com/r/x/comments/n/", nsfw: true, date: "2026-11-12" })!.entry, { kind: "posted", source: "reddit", external_id: "https://www.reddit.com/r/x/comments/n/", title: "Posted in r/x" });
  assert.equal(redditPosted({ kind: "comment", community: "r/secret", private: true, date: "2026-11-12", time: "10:00" })!.entry.title, "Commented in r/secret");
  const saved = redditSaved({ kind: "post", community: "r/nsfwthing", title: "Not this", link: "https://www.reddit.com/r/nsfwthing/comments/z/", nsfw: true }, "saved", "2026-11-12")!;
  assert.deepEqual(saved.entry, { kind: "saved", source: "reddit", external_id: "saved:https://www.reddit.com/r/nsfwthing/comments/z/", title: "Saved a post in r/nsfwthing" });
  const c = redditSaved({ kind: "comment", community: "r/books", on: "A thread", text: "someone else's comment", link: "https://www.reddit.com/r/books/c/1/" }, "upvoted", "2026-11-12")!;
  assert.ok(!JSON.stringify(c).includes("someone else's"));
});

test("Reddit: saved and upvoted have no dates: the first check remembers what's there, a later one saves what's new on today", async () => {
  let items: Row[] = [{ kind: "post", community: "r/a", title: "Old one", link: "https://www.reddit.com/r/a/1/" }];
  const acct = fake((n, a) => (n === "my_saved" || n === "my_upvoted" ? { items } : { items: [] }));
  const state: Record<string, unknown> = {};
  const saved = all(redditRecent, acct).find((s) => s.id === "my_saved")!;
  assert.deepEqual((await saved.read(0, ctx(state))).entries, []);
  items = [{ kind: "post", community: "r/a", title: "New one", link: "https://www.reddit.com/r/a/2/" }, ...items];
  assert.deepEqual(titles(await saved.read(0, ctx(state))), ["New one"]);
  assert.ok(JSON.stringify(state).length < 400 && !JSON.stringify(state).includes("New one"), "hashes only");
  assert.deepEqual(acct.calls.at(-1)!.args, { limit: 25 });
});
