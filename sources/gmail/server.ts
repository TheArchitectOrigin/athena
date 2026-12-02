// Gmail: Google's adapter (netlify/lib/connectors/google-direct.ts), shared with Google Calendar, and the mail contracts.
import { defineServer } from "../../netlify/lib/sources";
import { googleAdapter } from "../../netlify/lib/connectors/google-direct";
import { withGmailRules } from "../../lib/mail-rules";
import { sharedMailPort } from "../../lib/capabilities/mail.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: googleAdapter,
  capabilities: {
    // Google's MCP server takes Gmail's own search syntax, so the rules go in the search.
    mail: { pushDown: withGmailRules },
    "mail.drafts": { port: sharedMailPort },
  },
});
