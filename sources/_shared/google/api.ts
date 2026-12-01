/**
 * Google's addresses and read scope that Gmail's and Google Calendar's manifests name. Pure data: manifests can't
 * import lib/connector-presets.ts (it imports every manifest), so these live here and connector-presets re-exports them.
 */
export type GoogleProvider = "gmail" | "google-calendar";

export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

/** Google's REST APIs, which Gmail and Google Calendar accounts call directly by default. */
export const GOOGLE_API_URL: Record<GoogleProvider, string> = {
  gmail: "https://gmail.googleapis.com/gmail/v1",
  "google-calendar": "https://www.googleapis.com/calendar/v3",
};
