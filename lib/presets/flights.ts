/**
 * Live flight times: OpenSky, which needs no key. Its manifest is
 * sources/opensky/.
 *
 * It feeds no collection and isn't offered to Claude: Athena reads it itself,
 * for the Travelling today strip, the push before a flight, the briefing and
 * Ask's flight_status (netlify/lib/live-flights.ts, where another provider
 * would plug in). Flights use it without an account; adding it in Sources
 * only says so.
 */
export const OPENSKY_API_URL = "https://opensky-network.org/api";
