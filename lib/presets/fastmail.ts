/**
 * Fastmail: email, read through Fastmail's own API (JMAP) with an API token
 * the owner makes in Fastmail's settings. No OAuth app to register.
 * Its manifest is sources/fastmail/.
 *
 * Athena calls JMAP itself (netlify/lib/connectors/fastmail-*.ts), with the
 * same tool names as Gmail and Outlook, so recipes, precheck and Ask read a
 * Fastmail account unchanged. A "Read data" token is enough: Athena only
 * sends JMAP's query and get methods, plus one new draft when drafts are on
 * (which needs "Make changes"). "Send email" is never needed.
 */

/** Where a token finds its account: the JMAP session. */
export const FASTMAIL_SESSION_URL = "https://api.fastmail.com/jmap/session";

/**
 * Fastmail has no OAuth scopes: its API token either has "Make changes" or
 * it doesn't. This word in the account's scope is Athena's own switch; the
 * token's permission is Fastmail's, and a read-only token is refused there.
 */
export const FASTMAIL_DRAFT_MARKER = "drafts";

/** Does Athena call Fastmail's API itself for this account? Every one with a token. */
export function fastmailDirect(c: { provider: string; auth_type: string }): boolean {
  return c.provider === "fastmail" && c.auth_type === "token";
}
