import assert from "node:assert/strict";
import { test } from "node:test";
import { failReason, runDetails, type RunLike } from "./collection-words";

const failed = (error: string): RunLike =>
  ({ id: "run-1", collection_id: "c1", trigger: "schedule", status: "failed", started_at: null, finished_at: "2026-01-05T09:30:00.000Z", created_at: "2026-01-05T09:29:00.000Z", summary: "", error, stats: {} }) as unknown as RunLike;

test("a failure Athena doesn't recognise still says so in words", () => {
  assert.equal(failReason(failed("While asking Claude (turn 2): TypeError: Cannot read properties of undefined"), []), "Something went wrong on Athena's side. It tries again next time");
});

test("a stalled or unstarted run says which", () => {
  assert.equal(failReason(failed("Stopped before finishing (time limit or crash)"), []), "It stopped before finishing. It tries again next time");
  assert.equal(failReason(failed("Never started"), []), "It never started. It tries again next time");
  assert.equal(failReason(failed("Couldn't start the run: background function answered 500"), []), "It couldn't start. It tries again next time");
});

test("the step prefix doesn't hide a reason Athena knows", () => {
  assert.equal(failReason(failed("While asking Claude (turn 1): InternalServerError (HTTP 529): overloaded_error"), []), "The AI was busy. It tries again next time");
  assert.equal(failReason(failed("While loading the collection: The collection was deleted"), []), "The collection was deleted");
});

test("Details are the stored error, with the run's id and time", () => {
  assert.equal(runDetails(failed("While copying TripIt trips: fetch failed ← caused by ECONNRESET")), "While copying TripIt trips: fetch failed ← caused by ECONNRESET\n\nRun run-1, 2026-01-05T09:30:00.000Z");
  assert.equal(runDetails(failed("   ")), "");
  assert.equal(runDetails({ ...failed("x"), status: "succeeded" }), "");
});
