/**
 * iCloud services Athena reaches over CalDAV and CardDAV (Calendar, Contacts).
 * Their manifests are sources/icloud-calendar/ and sources/icloud-contacts/.
 *
 * Apple has no general iCloud API and no OAuth for it, but Calendar speaks
 * CalDAV and Contacts CardDAV, with the owner's Apple ID and an
 * app-specific password over HTTP Basic. Athena calls them itself
 * (netlify/lib/connectors/icloud-*.ts), sending only GET, PROPFIND and
 * REPORT, with Google Calendar's tool names for Calendar, so recipes,
 * precheck and Ask read it unchanged.
 */

export type AppleProvider = "icloud-calendar" | "icloud-contacts";

/** Where discovery starts. The account's own servers (p42-caldav.icloud.com…) come back from there. */
export const ICLOUD_CALDAV_URL = "https://caldav.icloud.com";
export const ICLOUD_CARDDAV_URL = "https://contacts.icloud.com";

export function isAppleProvider(provider: string): provider is AppleProvider {
  return provider === "icloud-calendar" || provider === "icloud-contacts";
}

/** Does Athena call iCloud itself for this account? Every iCloud account, with its Apple ID and app-specific password. */
export function appleDirect(c: { provider: string; auth_type: string }): boolean {
  return isAppleProvider(c.provider) && c.auth_type === "token";
}

/**
 * The calendars an iCloud Calendar account doesn't read, by id, kept in the
 * account's `scope` (iCloud has no OAuth scopes): space-separated, empty when
 * it reads them all. Stored as the ones switched off, so a calendar added
 * later is read without anyone having to switch it on. Athena's own
 * markers (with a colon, like the invites switch) aren't calendars.
 */
export function skippedCalendars(scope: string | null | undefined): string[] {
  return (scope ?? "").split(/\s+/).filter((id) => id && !id.includes(":"));
}

/** "Let Athena answer invites" on iCloud: no OAuth scopes, so Athena's own marker, kept in `scope` beside the calendars switched off. */
export const ICLOUD_RSVP_MARKER = "athena:answer-invites";

/** An app-specific password as Apple shows it: four groups of four lowercase letters. */
export const APP_PASSWORD_SHAPE = /^[a-z]{4}-?[a-z]{4}-?[a-z]{4}-?[a-z]{4}$/;

export const APPLE_ID = { label: "Apple ID", placeholder: "you@icloud.com", autocomplete: "username", inputmode: "email" } as const;

export const ICLOUD_HELP =
  "Make an app-specific password at appleid.apple.com, under Sign-In and Security, then App-Specific Passwords. Name it Athena. The same password works for Calendar and Contacts.";
