/**
 * Health services reached through their own APIs. Figures are sealed (docs: security/encryption).
 * Each service is a folder in sources/<id>/ (manifest, adapter, and its health capability); this file keeps what
 * an adapter and its manifest share.
 *
 * None runs an MCP server, so Athena calls each API itself (sources/<id>/adapter.ts), reads only. Each signs in
 * with the owner's own app. The hourly check (or a Life log run, through athena_health_day) seals each day's
 * figures (lib/capabilities/health.ts); nothing here stores them.
 */

export const STRAVA_API_URL = "https://www.strava.com/api/v3";
export const OURA_API_URL = "https://api.ouraring.com/v2";
export const WITHINGS_API_URL = "https://wbsapi.withings.net";
export const WHOOP_API_URL = "https://api.prod.whoop.com/developer/v2";
export const POLAR_API_URL = "https://www.polaraccesslink.com/v3";

/** Strava: your profile and every activity, private ones included. Comma-separated, as Strava wants. */
export const STRAVA_SCOPE = "read,activity:read_all";
/** Oura: daily sleep, readiness and activity, workouts, sessions (meditation, breathing) and tags. Not heart rate series or personal details. */
export const OURA_SCOPE = "daily workout session tag";
/** Withings: measures (weight, body), activity, sleep. Comma-separated, as Withings wants. */
export const WITHINGS_SCOPE = "user.metrics,user.activity,user.sleepevents";
/** Whoop: sleep, workouts, recovery and cycles; `offline` for a refresh token. Not profile or body measurements. */
export const WHOOP_SCOPE = "read:sleep read:workout read:recovery read:cycles offline";
/** Polar AccessLink has one scope. */
export const POLAR_SCOPE = "accesslink.read_all";

export const SEALED = "Athena encrypts the figures and shows them only to you, on your days and on the Health page.";
