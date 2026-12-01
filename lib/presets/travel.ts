/**
 * Places and travel: Swarm (Foursquare) check-ins, reached through its own
 * API with the owner's own Foursquare app. Its manifest is sources/swarm/.
 *
 * Athena reads check-ins only (netlify/lib/connectors/swarm-direct.ts) and
 * never checks in. Where you've been is sealed (docs: security/encryption):
 * check-ins go straight into lib/places-visits.ts, never through
 * Claude (netlify/lib/connectors/swarm-sync.ts). Google Maps Timeline isn't
 * an account: it's a file, imported from the Places page.
 */
export const SWARM_API_URL = "https://api.foursquare.com/v2";
/** Foursquare's v2 API wants a version date on every call. */
export const SWARM_API_VERSION = "20240601";
