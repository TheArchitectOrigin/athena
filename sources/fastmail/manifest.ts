// Fastmail: email over JMAP with an API token (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import type { MailDraftsOptions, MailOptions } from "../../lib/capabilities/mail";
import { FASTMAIL_DRAFT_MARKER, FASTMAIL_SESSION_URL } from "./preset";

export default defineSource({
  id: "fastmail",
  label: "Fastmail",
  tagline: "Search and read your email",
  icon: "mail",
  category: "email-calendar",
  order: 490,
  regions: "*",
  hosts: ["api.fastmail.com"],
  url: FASTMAIL_SESSION_URL,
  auth: "token",
  // app.fastmail.com/mail/Inbox/<thread>.<message> (./mail.ts viewUrl): the thread.
  itemId: (url) => /\/mail\/[^/]+\/([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/.exec(url.pathname)?.[1] ?? null,
  connections: [{ id: "token", auth: "token", via: "direct", provides: ["mail", "mail.drafts"] }],
  capabilities: {
    mail: { vocabulary: "folders", name: "Fastmail", draftsUrl: "https://app.fastmail.com/mail/Drafts/" } satisfies MailOptions,
    "mail.drafts": { scope: FASTMAIL_DRAFT_MARKER } satisfies MailDraftsOptions,
  },
  scope: "",
  aliases: ["jmap", "email"],
  readTools: ["search_threads", "get_thread", "get_message", "list_labels"],
  recipes: ["email-digest", "custom"],
  setup: {
    minutes: 2,
    steps: [
      { title: "Open Fastmail's settings", sub: "Go to Privacy & Security, then API tokens, and choose New API token." },
      { title: "Name it Athena and choose JMAP", sub: "Under Protocol, pick JMAP (not MCP or Dynamic DNS)." },
      { title: "Tick Read data", sub: "Tick Make changes too only if you want Athena to save drafts. Leave Send email off." },
    ],
    paste: { title: "Paste the token here", sub: "Athena reads your mail and never sends, moves or deletes it. You can remove the token in Fastmail at any time." },
  },
  ask: { tools: ["search_threads", "get_thread"], kind: "email" },
  help: "Athena reads your Fastmail email with an API token you make in Fastmail: no app to register. Choose the JMAP protocol and tick Read data. To let Athena save drafts, tick Make changes as well and turn on drafts below; never tick Send email. Athena reads email only, not your calendars or contacts.",
  app: { noMark: true },
});
