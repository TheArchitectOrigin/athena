/**
 * Live travel keys: Google Maps routes, TfL and National Rail live
 * departures, each a key the owner pastes. Their manifests are in sources/
 * (google-routes, tfl, national-rail).
 *
 * Like OpenSky (flights.ts), none of them feeds a collection or is offered to
 * Claude: Athena calls them itself, for Leave by (netlify/lib/proactive/
 * directions.ts), the briefing, the travel strip and Ask's train_status
 * (netlify/lib/live-travel.ts). Those read the key through travelKey()
 * (netlify/lib/travel-key.ts): the stored key first, then the old
 * environment variable, so a deploy that set one keeps working.
 *
 * "Check connection" makes one small read-only call with the key
 * (netlify/lib/connectors/live-travel-direct.ts).
 */
export type TravelKeyKind = "google-routes" | "tfl" | "national-rail";
export const TRAVEL_KEY_PROVIDERS: readonly TravelKeyKind[] = ["google-routes", "tfl", "national-rail"];
export const isTravelKeyProvider = (p: string): p is TravelKeyKind => (TRAVEL_KEY_PROVIDERS as readonly string[]).includes(p);

/** The environment variable each key used to live in, still read when no key is stored. */
export const TRAVEL_KEY_ENV: Record<TravelKeyKind, string> = {
  "google-routes": "ATHENA_GOOGLE_ROUTES_KEY",
  tfl: "ATHENA_TFL_KEY",
  "national-rail": "ATHENA_RDM_KEY",
};
