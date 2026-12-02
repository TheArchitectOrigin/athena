/**
 * Live travel keys: each a key the owner pastes for a source that provides a transit capability (sources/tfl,
 * sources/national-rail, sources/google-routes). Which sources take one comes from their manifests
 * (netlify/lib/travel-key.ts TRAVEL_KEY_PROVIDERS); they're read through travelKey(): the stored key first, then the
 * old environment variable below, so a deploy that set one keeps working.
 */

/** The environment variable each key used to live in, by source id, still read when no key is stored. */
export const TRAVEL_KEY_ENV: Readonly<Record<string, string>> = {
  "google-routes": "ATHENA_GOOGLE_ROUTES_KEY",
  tfl: "ATHENA_TFL_KEY",
  "national-rail": "ATHENA_RDM_KEY",
};
