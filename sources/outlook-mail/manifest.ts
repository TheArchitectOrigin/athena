// Outlook mail: Microsoft Graph (sources/_shared/microsoft/adapter.ts).
import { defineSource, linkParam } from "../../lib/sources/types";
import type { MailDraftsOptions, MailOptions } from "../../lib/capabilities/mail";
import { CLIENT_ID_HINT, ENTRA_STEPS, MICROSOFT_GRAPH_URL, OUTLOOK_DRAFT_SCOPE, OUTLOOK_MAIL_SCOPE } from "../_shared/microsoft/preset";
import { MICROSOFT_CLIENT_GUIDE } from "../_shared/microsoft/setup";

export default defineSource({
  id: "outlook-mail",
  label: "Outlook",
  tagline: "Search and read your email",
  icon: "mail",
  category: "email-calendar",
  order: 470,
  regions: "*",
  hosts: ["graph.microsoft.com", "login.microsoftonline.com"],
  privateHosts: ["outlook.office.com", "outlook.live.com"],
  url: MICROSOFT_GRAPH_URL,
  auth: "oauth",
  itemId: (url) => linkParam(url, "ItemID"),
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["mail", "mail.drafts"] }],
  capabilities: {
    mail: { vocabulary: "folders", name: "Outlook", draftsUrl: "https://outlook.office.com/mail/drafts" } satisfies MailOptions,
    "mail.drafts": { scope: OUTLOOK_DRAFT_SCOPE } satisfies MailDraftsOptions,
  },
  scope: OUTLOOK_MAIL_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Microsoft",
  readTools: ["search_threads", "get_thread", "get_message", "list_labels"],
  recipes: ["email-digest", "custom"],
  clientIdHint: CLIENT_ID_HINT,
  ask: { tools: ["search_threads", "get_thread"], kind: "email" },
  help: `Register Athena with Microsoft once, free. ${ENTRA_STEPS} One registration covers Outlook Calendar and all your Microsoft accounts. Athena can read your mail but never send, move or delete it.`,
  app: { clientGuide: MICROSOFT_CLIENT_GUIDE },
});
