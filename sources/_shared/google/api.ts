/**
 * Google's addresses and read scope that Gmail's and Google Calendar's manifests name. Pure data: manifests can't
 * import lib/connector-presets.ts (it imports every manifest), so these live here and connector-presets re-exports them.
 */
export type GoogleProvider = "gmail" | "google-calendar";

export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

/**
 * Google has no drafts-only permission: gmail.compose also allows sending.
 * Athena asks for it only when you turn on drafts for an account, uses it
 * only for create_draft, and mcp-client's callTool refuses every send tool.
 */
export const GMAIL_DRAFT_SCOPE = "https://www.googleapis.com/auth/gmail.compose";

/** Google Calendar's write permission: answering invites, and adding and moving events. Asked for only when one is switched on. */
export const CALENDAR_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";

/** Google's REST APIs, which Gmail and Google Calendar accounts call directly by default. */
export const GOOGLE_API_URL: Record<GoogleProvider, string> = {
  gmail: "https://gmail.googleapis.com/gmail/v1",
  "google-calendar": "https://www.googleapis.com/calendar/v3",
};

/** Google's MCP servers, for an account switched to them (`oauth.google_route`). */
export const GOOGLE_MCP_URL: Record<GoogleProvider, string> = {
  gmail: "https://gmailmcp.googleapis.com/mcp/v1",
  "google-calendar": "https://calendarmcp.googleapis.com/mcp/v1",
};
