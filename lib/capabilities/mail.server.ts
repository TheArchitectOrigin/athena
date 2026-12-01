/**
 * The server half of the mail capabilities: what a source's server.ts implements for `mail` and `mail.drafts`
 * (lib/capabilities/mail.ts has the contract). Adding them to CapabilityImplementations makes defineServer require
 * them from every source whose connections provide mail.
 */
import type { MailRules } from "../mail-rules";
import type { MailPort } from "./mail";

/** `mail`: what the driver (mail-guard.ts guardMail) needs beyond the tools themselves. */
export interface MailSource {
  /**
   * The owner's rules put into a search, for a route Athena can't change (an MCP server), so its pages still fill;
   * the driver checks every reply whether or not this is set. Athena's own adapters put the rules in themselves.
   */
  pushDown?(query: string, rules: MailRules): string;
}

/** `mail.drafts`: the port lib/drafts.ts saves through. Loaded when it's needed, so a server module imports no client. */
export interface MailDraftsSource {
  port(): Promise<MailPort>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    mail: MailSource;
    "mail.drafts": MailDraftsSource;
  }
}

/** The port every mail source shares today: their tools have Gmail's names and shapes (gmail-drafts.ts). */
export const sharedMailPort = (): Promise<MailPort> => import("../../netlify/lib/connectors/gmail-drafts").then((m) => m.mailPort);
