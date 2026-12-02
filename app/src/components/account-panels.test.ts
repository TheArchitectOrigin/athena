import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import { accountPanels, accountSource, importOnly, SOURCE_PANELS } from "./account-panels";

const panels = (provider: string, auth_type: "oauth" | "token" | "none", problem = false, oauth: { google_route?: string } = {}) => {
  const a = accountSource({ provider, auth_type, oauth } as Parameters<typeof accountSource>[0], problem);
  return [...accountPanels(a, "reads"), "|", ...accountPanels(a, "writes")];
};

test("every panel a manifest names is one the account page draws", () => {
  for (const m of SOURCE_MANIFESTS) for (const p of m.panels ?? []) assert.ok((SOURCE_PANELS as readonly string[]).includes(p), `${m.id}: ${p}`);
});

test("each account gets the panels the provider checks gave it", () => {
  assert.deepEqual(panels("gmail", "oauth"), ["mail-rules", "|", "drafts"]);
  assert.deepEqual(panels("gmail", "oauth", false, { google_route: "mcp" }), ["mail-rules", "|", "drafts"]);
  assert.deepEqual(panels("gmail", "oauth", true), ["|", "drafts"]);
  assert.deepEqual(panels("outlook-mail", "oauth"), ["mail-rules", "|", "drafts"]);
  assert.deepEqual(panels("fastmail", "token"), ["mail-rules", "|", "drafts"]);
  assert.deepEqual(panels("google-calendar", "oauth"), ["calendars", "|", "invites", "moving"]);
  assert.deepEqual(panels("google-calendar", "oauth", true), ["|", "invites", "moving"]);
  assert.deepEqual(panels("google-calendar", "oauth", false, { google_route: "mcp" }), ["|"]);
  assert.deepEqual(panels("icloud-calendar", "token"), ["calendars", "|", "invites", "moving"]);
  assert.deepEqual(panels("icloud-calendar", "token", true), ["|"]);
  assert.deepEqual(panels("spotify", "oauth"), ["history", "playlists", "|"]);
  assert.deepEqual(panels("spotify", "oauth", true), ["|"]);
  assert.deepEqual(panels("youtube", "oauth", true), ["watch-history", "|"]);
  assert.deepEqual(panels("goodreads", "none"), ["reading-history", "|"]);
  assert.deepEqual(panels("netflix", "none"), ["viewing-history", "|"]);
  assert.deepEqual(panels("swarm", "oauth"), ["timeline", "|"]);
  assert.deepEqual(panels("notion", "oauth"), ["|", "documents-write"]);
  assert.deepEqual(panels("google-docs", "oauth"), ["|", "documents-write"]);
  assert.deepEqual(panels("linear", "token"), ["|"]);
  assert.deepEqual(panels("custom", "oauth"), ["|"]);
});

test("a source whose every connection is a file has an import-only page", () => {
  assert.equal(importOnly(accountSource({ provider: "netflix", auth_type: "none", oauth: {} } as Parameters<typeof accountSource>[0], false)), true);
  assert.equal(importOnly(accountSource({ provider: "goodreads", auth_type: "none", oauth: {} } as Parameters<typeof accountSource>[0], false)), false);
});
