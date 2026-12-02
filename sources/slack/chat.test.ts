// Slack as a chat service: its identities, DM links and manifest entries. Run: npx tsx --test sources/slack/chat.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSlackIdentity, slackChat, slackDmLink, slackDrafts, SLACK_OPEN } from "./chat";
import { chatInfoProblem } from "../../lib/capabilities/chat";
import manifest from "./manifest";

test("Slack identities: member IDs, with or without the workspace, links and handles", () => {
  assert.deepEqual(parseSlackIdentity("U04ABCDEF"), { user: "U04ABCDEF", team: null, handle: null });
  assert.deepEqual(parseSlackIdentity("@W012ABCDE"), { user: "W012ABCDE", team: null, handle: null });
  assert.deepEqual(parseSlackIdentity("T01TEAM12/U04ABCDEF"), { user: "U04ABCDEF", team: "T01TEAM12", handle: null });
  assert.deepEqual(parseSlackIdentity("T01TEAM12:U04ABCDEF"), { user: "U04ABCDEF", team: "T01TEAM12", handle: null });
  assert.deepEqual(parseSlackIdentity("https://app.slack.com/client/T01TEAM12/D05DMCHAT1"), { user: "D05DMCHAT1", team: "T01TEAM12", handle: null });
  // Saved identities are lowercased: still a member ID. A handle isn't one, even one that starts with u.
  assert.deepEqual(parseSlackIdentity("u04abcdef"), { user: "U04ABCDEF", team: null, handle: null });
  assert.deepEqual(parseSlackIdentity("t01team12/u04abcdef"), { user: "U04ABCDEF", team: "T01TEAM12", handle: null });
  assert.deepEqual(parseSlackIdentity("@ursula"), { user: null, team: null, handle: "ursula" });
  assert.deepEqual(parseSlackIdentity("wilhelmina"), { user: null, team: null, handle: "wilhelmina" });
  assert.deepEqual(parseSlackIdentity("priya.shah"), { user: null, team: null, handle: "priya.shah" });
});

test("Slack DM deep links", () => {
  assert.equal(slackDmLink("T01TEAM12/U04ABCDEF"), "slack://user?team=T01TEAM12&id=U04ABCDEF");
  assert.equal(slackDmLink("U04ABCDEF", "T01TEAM12"), "slack://user?team=T01TEAM12&id=U04ABCDEF");
  assert.equal(slackDmLink("https://app.slack.com/client/T01TEAM12/D05DMCHAT1"), "slack://channel?team=T01TEAM12&id=D05DMCHAT1");
  // No workspace: Slack's redirect finds it.
  assert.equal(slackDmLink("U04ABCDEF"), "https://slack.com/app_redirect?channel=U04ABCDEF");
  // A handle alone can't open a DM; the sheet opens Slack instead.
  assert.equal(slackDmLink("priya"), null);
  assert.equal(slackDmLink(""), null);
  assert.equal(slackDmLink(null), null);
  assert.equal(SLACK_OPEN, "slack://open");
});

test("a Slack handle is saved bare and lowercased, and shown with its @", () => {
  assert.equal(slackChat.normalise(" @Priya "), "priya");
  assert.equal(slackChat.display("priya"), "@priya");
  assert.equal(slackChat.looksLike?.("@priya"), true);
  assert.equal(slackChat.looksLike?.("priya"), false);
  // Drafts look a member ID up when all Athena has is a handle.
  assert.equal(slackDrafts.resolved("priya"), false);
  assert.equal(slackDrafts.resolved("t01team12/u04abcdef"), true);
  assert.equal(slackDrafts.link("priya"), null);
  assert.equal(slackDrafts.open, SLACK_OPEN);
  assert.equal(chatInfoProblem(manifest), null);
});
