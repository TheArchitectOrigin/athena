/**
 * Google Docs: where "Send to Google Docs" puts a note. Its manifest
 * is sources/google-docs/.
 *
 * It feeds no collection and isn't offered to Claude: Athena writes to it
 * itself (lib/documents.ts, netlify/lib/connectors/google-docs.ts). The only
 * permission asked for is drive.file, so Google lets Athena see and change
 * only the files Athena made: its "Athena" folder and the docs in it.
 */

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE_DOCS_URL = "https://docs.googleapis.com/v1";

/** Does Athena call Google's API itself for this account? Every Google Docs account. */
export function documentsDirect(c: { provider: string; auth_type: string }): boolean {
  return c.provider === "google-docs" && c.auth_type === "oauth";
}
