// Where a pull of notes leaves its cursor (sync.ts nextCursor), so a burst of changes arrives a page at a time.
// Run: npx tsx --test app/src/db/sync-cursor.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextCursor } from "./sync";

const page = (n: number, last: string) => Array.from({ length: n }, (_, i) => ({ updated_at: i === n - 1 ? last : "2026-01-01T00:00:00.000Z" }));

test("a short page means every change is in: the cursor moves to when the pull started", () => {
  assert.equal(nextCursor([page(3, "2026-01-02T00:00:00.000Z")], "2026-01-03T00:00:00.000Z", 200), "2026-01-03T00:00:00.000Z");
  assert.equal(nextCursor([[]], "2026-01-03T00:00:00.000Z", 200), "2026-01-03T00:00:00.000Z");
});

test("a full page means there's more: the cursor moves to the last change read, not past the rest", () => {
  assert.equal(nextCursor([page(200, "2026-01-02T10:00:00.000Z")], "2026-01-03T00:00:00.000Z", 200), "2026-01-02T10:00:00.000Z");
});
