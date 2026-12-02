// Chat as a kind of channel: a made-up second chat service, declared only in a manifest, gets handles and drafts with
// no change to core, and Slack's stay as they were. Run: npx tsx --test lib/capabilities/chat.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { defineSource } from "../sources/types";
import slack from "../../sources/slack/manifest";
import {
  channelLabel,
  channelNoun,
  chatChannels,
  chatInfoProblem,
  chatSources,
  draftChannelOrder,
  draftWhat,
  readChannel,
  useChatManifests,
  type ChatDraftsMeta,
  type ChatMeta,
} from "./chat";
import { chooseChannel, draftSystemPrompt, interactionChannel, reachFor } from "../drafts";
import { readDraftChannels } from "../draft-prefs";
import { messageMaxChars, messageStyleProblems } from "../writing-style";
import { normaliseIdentity } from "../memory";
import { BASE_PURPOSES } from "../data-box";

/** Hollerbox: a chat service that doesn't exist, with handles like "~sam" and a link that opens the chat. */
const hollerChat: ChatMeta = {
  handleHint: "Their Hollerbox name",
  looksLike: (raw) => raw.trim().startsWith("~"),
  normalise: (raw) => raw.trim().replace(/^~/, "").toLowerCase(),
  display: (value) => `~${value}`,
  sampleHandle: "sam",
};
const hollerDrafts: ChatDraftsMeta = {
  noun: "Hollerbox message",
  sub: "Opens the chat with them",
  style: "How to write the Hollerbox message:\n- Two sentences at most. British English.",
  maxChars: 200,
  resolved: (handle) => handle.length > 2,
  link: (handle) => (handle ? `https://hollerbox.example.com/to/${encodeURIComponent(handle)}` : null),
  open: "https://hollerbox.example.com/",
  needsHandle: "Add their Hollerbox name to open the chat with them.",
};
const hollerbox = defineSource({
  id: "holler-box",
  label: "Hollerbox",
  tagline: "Messages with friends",
  icon: "inbox",
  category: "chat",
  order: 41,
  regions: "*",
  hosts: [],
  url: "https://mcp.hollerbox.example.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: ["chat", "chat.drafts"] }],
  capabilities: { chat: hollerChat, "chat.drafts": hollerDrafts },
  scope: "",
  readTools: [],
  recipes: ["custom"],
  help: "A made-up chat service for tests.",
});
const HOLLER = "chat:holler_box" as const;
const SLACK = "chat:slack" as const;

function withHollerbox(fn: () => void) {
  const undo = useChatManifests([slack, hollerbox]);
  try {
    fn();
  } finally {
    undo();
  }
}

test("the registry's chat services: Slack, with handles and drafts", () => {
  assert.deepEqual(chatSources().map((s) => [s.key, s.name, !!s.drafts]), [["slack", "Slack", true]]);
  assert.deepEqual(chatChannels(), [SLACK]);
  assert.deepEqual(draftChannelOrder(), ["email", "text", "whatsapp", "telegram", SLACK]);
  assert.equal(channelLabel(SLACK), "Slack");
  assert.equal(channelNoun(SLACK), "Slack message");
  assert.equal(draftWhat(SLACK), "Slack message");
  assert.equal(draftWhat("telegram"), "Telegram message");
  assert.equal(draftWhat("text"), "Text");
});

test("every chat manifest says everything core shows, and no storage key is a blind-index purpose", () => {
  for (const s of chatSources()) assert.ok(!(BASE_PURPOSES as readonly string[]).includes(s.key), `${s.key} would share a blind index with ${s.key}`);
  assert.equal(chatInfoProblem(hollerbox), null);
  assert.match(chatInfoProblem({ ...hollerbox, capabilities: { ...hollerbox.capabilities, "chat.drafts": { ...hollerDrafts, noun: "Holler" } } })!, /noun/);
  assert.match(chatInfoProblem({ ...hollerbox, capabilities: { ...hollerbox.capabilities, "chat.drafts": { ...hollerDrafts, style: "Short." } } })!, /British English/);
  assert.match(chatInfoProblem({ ...hollerbox, capabilities: { "chat.drafts": hollerDrafts } })!, /needs chat/);
});

test("channels as sent or saved: a chat service by its storage key alone reads as its channel", () => {
  assert.equal(readChannel("email"), "email");
  assert.equal(readChannel(SLACK), SLACK);
  assert.equal(readChannel("slack"), SLACK);
  assert.equal(readChannel("holler_box"), null);
  assert.equal(readChannel("signal"), null);
  assert.equal(readChannel(3), null);
  withHollerbox(() => {
    assert.equal(readChannel("holler_box"), HOLLER);
    assert.equal(readChannel(HOLLER), HOLLER);
  });
});

test("a second chat service gets drafts with no change to core", () =>
  withHollerbox(() => {
    assert.deepEqual(draftChannelOrder(), ["email", "text", "whatsapp", "telegram", SLACK, HOLLER]);
    assert.deepEqual(readDraftChannels([HOLLER, "email", "slack"]), ["email", SLACK, HOLLER]);
    assert.equal(channelLabel(HOLLER), "Hollerbox");
    assert.equal(draftWhat(HOLLER), "Hollerbox message");

    // Its handles reach them; a catch-up there counts as using it.
    const reach = reachFor(null, [
      { kind: "chat", source: "holler_box", value: "sam" },
      { kind: "chat", source: "slack", value: "u04abcdef" },
    ]);
    assert.deepEqual(reach.chat, { holler_box: "sam", slack: "u04abcdef" });
    assert.equal(interactionChannel({ channel: "message", source: "holler-box-dm" }), HOLLER);
    assert.equal(interactionChannel({ channel: "message", source: "slack-work" }), SLACK);
    const recent = [
      { channel: "message" as const, source: "holler-box", at: "2026-11-30T10:00:00Z" },
      { channel: "message" as const, source: "holler-box", at: "2026-11-29T10:00:00Z" },
      { channel: "message" as const, source: "slack", at: "2026-11-28T10:00:00Z" },
    ];
    assert.deepEqual(chooseChannel({ reach, recent, enabled: ["email", SLACK, HOLLER] }), { channel: HOLLER, available: [HOLLER, SLACK] });
    // Off in Settings: not offered.
    assert.deepEqual(chooseChannel({ reach, recent, enabled: ["email", SLACK] }).available, [SLACK]);
    // No handle there: it can't reach them.
    assert.ok(!chooseChannel({ reach: { ...reach, chat: {} }, recent, enabled: ["email", HOLLER] }).available.includes(HOLLER));

    // Its own writing rules, length and wording.
    assert.match(draftSystemPrompt(HOLLER), /You draft Hollerbox messages[\s\S]*How to write the Hollerbox message/);
    assert.equal(messageMaxChars(HOLLER), 200);
    assert.deepEqual(messageStyleProblems("word ".repeat(50).trim(), HOLLER), ["longer than 200 characters"]);
    // Lists are Slack's own: Hollerbox's manifest doesn't allow them.
    assert.deepEqual(messageStyleProblems("Two things:\n- the deck\n- the budget", HOLLER), ["bullet points"]);
    assert.deepEqual(messageStyleProblems("Two things:\n- the deck\n- the budget", SLACK), []);
  }));

test("a second chat service's handles are saved as it says, and Slack's as before", () =>
  withHollerbox(() => {
    assert.equal(normaliseIdentity("chat", " ~Sam ", "holler_box"), "sam");
    assert.equal(normaliseIdentity("chat", " @Priya ", "slack"), "priya");
    assert.equal(hollerDrafts.link("sam"), "https://hollerbox.example.com/to/sam");
  }));
