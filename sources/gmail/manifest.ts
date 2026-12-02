// Gmail: Google's REST API (sources/_shared/google/adapter.ts), or Google's MCP server when the account is switched to it.
import { defineSource } from "../../lib/sources/types";
import type { MailDraftsOptions, MailOptions } from "../../lib/capabilities/mail";
import { GMAIL_DRAFT_SCOPE, GMAIL_READ_SCOPE, GOOGLE_API_URL } from "../_shared/google/api";
import { googleClientGuide } from "../_shared/google/setup";

export default defineSource({
  id: "gmail",
  label: "Gmail",
  tagline: "Search and read your email",
  icon: "mail",
  category: "email-calendar",
  order: 0,
  regions: "*",
  hosts: ["gmail.googleapis.com", "oauth2.googleapis.com"],
  privateHosts: ["mail.google.com"],
  url: GOOGLE_API_URL.gmail,
  auth: "oauth",
  itemId: (url) => /#[^/]+\/([A-Za-z0-9_-]+)$/.exec(url.hash)?.[1] ?? null,
  connections: [
    { id: "oauth", auth: "oauth", via: "direct", provides: ["mail", "mail.drafts"] },
    { id: "mcp", auth: "oauth", via: "mcp", oauthRoute: "mcp", provides: ["mail", "mail.drafts"] },
  ],
  capabilities: {
    mail: { vocabulary: "labels", name: "Gmail", draftsUrl: "https://mail.google.com/mail/#drafts" } satisfies MailOptions,
    "mail.drafts": { scope: GMAIL_DRAFT_SCOPE } satisfies MailDraftsOptions,
  },
  scope: GMAIL_READ_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: ["search_threads", "get_thread", "get_message", "list_labels"],
  recipes: ["email-digest", "custom"],
  ask: { tools: ["search_threads", "get_thread"], kind: "email" },
  help:
    "Google doesn't let apps register themselves, so Athena uses an OAuth client from your own Google Cloud project. In that project, turn on the Gmail API, create an OAuth client (type “Web application”), add the redirect URI above, and paste the client's ID and secret. One client works for all your Google accounts. Athena asks for read-only access.",
  app: { clientGuide: googleClientGuide({ name: "Gmail API", id: "gmail.googleapis.com" }), trigger: { label: "Gmail", kind: "email", when: "an email arrives", order: 1 } },
});
