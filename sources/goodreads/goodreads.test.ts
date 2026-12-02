// Goodreads against the plays and library contracts (lib/capabilities/plays.test-kit.ts), on made-up shelves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const shelves: Record<string, unknown[]> = {
  read: [{ title: "A Made-Up Novel", author: "An Invented Author", rating: "4/5", link: "https://www.goodreads.com/review/show/9000001", noticed_on: "2026-11-11" }],
  "currently-reading": [{ title: "An Imaginary Memoir", author: "Nobody Real", link: "https://www.goodreads.com/review/show/9000002", noticed_on: "2026-11-11" }],
  "to-read": [{ title: "A Pretend Atlas", link: "https://www.goodreads.com/review/show/9000003", noticed_on: "2026-11-12" }],
};

test("Goodreads: finished, started and want to read as read and saved entries, each book for Watch & read, under the contracts", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (_name, args) => ({ books: shelves[String(args.shelf)] ?? [] }) });
  assert.deepEqual(recent.entries.map((e) => [e.entry.kind, e.entry.external_id, e.entry.note]), [
    ["read", "book:r9000001", "finished"],
    ["read", "started:r9000002", "started"],
    ["saved", "want:r9000003", "want to read"],
  ]);
  assert.deepEqual(recent.watchRead.map((w) => [w.kind, w.status]), [["book", "done"], ["book", "reading"], ["book", "queued"]]);
});
