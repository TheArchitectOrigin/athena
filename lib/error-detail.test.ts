import assert from "node:assert/strict";
import { test } from "node:test";
import { errorDetail, stackLines } from "./error-detail";

test("a plain error is its message", () => {
  assert.equal(errorDetail(new Error("The collection was deleted")), "The collection was deleted");
});

test("fetch failed says what failed underneath", () => {
  const cause = Object.assign(new Error("getaddrinfo ENOTFOUND mail.example.com"), { code: "ENOTFOUND" });
  const e = new TypeError("fetch failed", { cause });
  assert.equal(errorDetail(e), "TypeError: fetch failed ← caused by getaddrinfo ENOTFOUND mail.example.com");
});

test("a service's status, code and request id are kept", () => {
  const e = Object.assign(new Error("Overloaded"), { name: "InternalServerError", status: 529, requestID: "req_123" });
  assert.equal(errorDetail(e), "InternalServerError (HTTP 529, request req_123): Overloaded");
  // A status the message already starts with isn't said twice.
  const said = Object.assign(new Error("529 Overloaded"), { status: 529 });
  assert.equal(errorDetail(said), "529 Overloaded");
  const coded = Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
  assert.equal(errorDetail(coded), "socket hang up (ECONNRESET)");
});

test("several errors at once are listed", () => {
  const e = new AggregateError([new Error("one"), new Error("two")], "Both failed");
  assert.equal(errorDetail(e), "AggregateError: Both failed [one; two]");
});

test("anything thrown reads as text, and a loop of causes stops", () => {
  assert.equal(errorDetail("plain"), "plain");
  assert.equal(errorDetail({ reason: "odd" }), '{"reason":"odd"}');
  assert.equal(errorDetail(null), "unknown error");
  const a = new Error("a");
  const b = new Error("b", { cause: a });
  (a as Error & { cause?: unknown }).cause = b;
  assert.equal(errorDetail(b), "b ← caused by a");
});

test("long detail is cut to the limit", () => {
  const text = errorDetail(new Error("x".repeat(3000)), 100);
  assert.equal(text.length, 100);
  assert.ok(text.endsWith("…"));
});

test("stack lines are only the frames", () => {
  const lines = stackLines(new Error("boom"));
  assert.ok(lines.length > 0);
  assert.ok(lines.split("\n").every((l) => /^\s+at /.test(l)));
  assert.equal(stackLines("not an error"), "");
});
