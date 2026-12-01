// Outlook mail: Microsoft's adapter (netlify/lib/connectors/microsoft-direct.ts), shared with Outlook Calendar, and the mail contracts.
import { defineServer } from "../../netlify/lib/sources";
import { microsoftAdapter } from "../../netlify/lib/connectors/microsoft-direct";
import { sharedMailPort } from "../../lib/capabilities/mail.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: microsoftAdapter,
  // Direct only: the adapter reads Gmail's syntax into Graph's (microsoft-mail.ts graphQuery) and applies the rules itself.
  capabilities: { mail: {}, "mail.drafts": { port: sharedMailPort } },
});
