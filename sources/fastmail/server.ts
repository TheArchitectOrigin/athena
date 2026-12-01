// Fastmail: its JMAP adapter (netlify/lib/connectors/fastmail-direct.ts) and the mail contracts.
import { defineServer } from "../../netlify/lib/sources";
import { fastmailAdapter } from "../../netlify/lib/connectors/fastmail-direct";
import { sharedMailPort } from "../../lib/capabilities/mail.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: fastmailAdapter,
  // Direct only: the adapter reads Gmail's syntax into a JMAP filter (fastmail-mail.ts jmapQuery) and applies the rules itself.
  capabilities: { mail: {}, "mail.drafts": { port: sharedMailPort } },
});
