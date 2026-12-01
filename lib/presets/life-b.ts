/**
 * More of the Life log, from the connectors audit:
 * ListenBrainz, Raindrop.io and Eventbrite, reached through their own APIs
 * (netlify/lib/connectors/{listenbrainz,raindrop,eventbrite}-direct.ts),
 * GETs only. Each service's manifest is in sources/<id>/; this file keeps what
 * its adapter and manifest share.
 *
 *  - ListenBrainz: no sign-in. A username or profile link; listens on
 *    ListenBrainz are public, so its API reads them without a key.
 *  - Raindrop.io: a test token from the owner's own app in Raindrop's
 *    integrations settings. A test token reaches only the owner's bookmarks.
 *  - Eventbrite: the private token of the owner's own API key. Athena reads
 *    only the orders they placed as a ticket buyer.
 *
 * All three have history, which Athena loads when the account is connected
 * (backfill-tools.ts).
 */
export type LifeBProvider = "listenbrainz" | "raindrop" | "eventbrite";

export const LISTENBRAINZ_API_URL = "https://api.listenbrainz.org/1";
export const RAINDROP_API_URL = "https://api.raindrop.io/rest/v1";
export const EVENTBRITE_API_URL = "https://www.eventbriteapi.com/v3";

/** Hosts a ListenBrainz profile address may be on. */
export const LISTENBRAINZ_HOSTS = ["listenbrainz.org", "www.listenbrainz.org"];
