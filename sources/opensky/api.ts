/**
 * OpenSky, the open ADS-B network's live positions, as Athena asks it for a flight booking (flights). No key: Athena
 * asks for the box around the airport a flight leaves from (or, near landing, the one it lands at) and looks for the
 * flight's callsign ("BA 432" flies as BAW432). That says on the ground, departed or landed; it has no schedule, gate
 * or terminal, so the terminal comes from the booking ("Heathrow T5"). A small box costs one of the 400 credits an
 * anonymous caller gets a day, and Athena stops a little before they run out.
 *
 * What leaves Athena: a box of latitude and longitude around an airport. Never a flight number, reference, seat, name
 * or booking id. The driver fetches through the SSRF guard, caches and rests when asked to (netlify/lib/live-flights.ts).
 */
import type { FlightState, FlightStatus, FlightsImplementation } from "../../lib/capabilities/flights";
import { airportByIata, callsignFor, type Airport } from "../../lib/capabilities/airports";
import { zonedParts } from "../../lib/dates";
import { bookedTerminal, bookingAirports, bookingFlight } from "../../lib/flight-text";

export const OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all";
export const OPENSKY_CACHE_MS = 150_000;
/** OpenSky's anonymous credits: stop a little before they run out. */
export const OPENSKY_KEEP_CREDITS = 10;
/** Half the box around an airport, in degrees (about 20 km north to south). */
const BOX = { lat: 0.18, lon: 0.28 };

/** One state vector: [icao24, callsign, origin_country, time_position, last_contact, longitude, latitude, baro_altitude, on_ground, velocity, …]. */
type StateVector = [string, string | null, string, number | null, number, number | null, number | null, number | null, boolean, number | null, ...unknown[]];

/** The aircraft flying as this callsign in OpenSky's answer, or null. */
export function findState(raw: unknown, callsign: string): { onGround: boolean; speed: number; seenAt: number } | null {
  const states = (raw as { states?: unknown } | null)?.states;
  if (!Array.isArray(states)) return null;
  for (const s of states as StateVector[]) {
    if (!Array.isArray(s) || typeof s[1] !== "string") continue;
    if (s[1].trim().toUpperCase() !== callsign) continue;
    return { onGround: s[8] === true, speed: typeof s[9] === "number" ? s[9] : 0, seenAt: typeof s[4] === "number" ? s[4] * 1000 : 0 };
  }
  return null;
}

function boxUrl(a: Airport): string {
  const u = new URL(OPENSKY_STATES_URL);
  u.searchParams.set("lamin", (a.lat - BOX.lat).toFixed(2));
  u.searchParams.set("lomin", (a.lon - BOX.lon).toFixed(2));
  u.searchParams.set("lamax", (a.lat + BOX.lat).toFixed(2));
  u.searchParams.set("lomax", (a.lon + BOX.lon).toFixed(2));
  return u.toString();
}

/**
 * What OpenSky's box says about a flight, given where the box is and the booked times. On the ground at the airport
 * it leaves from: nothing to say before it's due, "delayed" once it's 15 minutes past. In the air near either
 * airport: departed. On the ground where it lands: landed.
 */
export function readOpenSky(
  seen: { onGround: boolean; speed: number } | null,
  at: "from" | "to",
  ctx: { flight: string; leaves: number; now: Date; scheduled: string | null; terminal: string | null },
): FlightStatus | null {
  if (!seen) return null;
  let state: FlightState | null = null;
  if (at === "to") state = seen.onGround ? "landed" : "departed";
  else if (!seen.onGround) state = "departed";
  else if (ctx.now.getTime() > ctx.leaves + 15 * 60_000) state = "delayed";
  if (!state) return null;
  return {
    provider: "opensky",
    flight: ctx.flight,
    state,
    late: 0,
    scheduled: ctx.scheduled,
    expected: null,
    arrives: null,
    gate: null,
    terminal: state === "delayed" ? ctx.terminal : null,
    belt: null,
    checked_at: ctx.now.toISOString(),
  };
}

/** Rest once the credits left are this low. */
const spent = (h: Headers) => h.has("x-rate-limit-remaining") && Number(h.get("x-rate-limit-remaining")) <= OPENSKY_KEEP_CREDITS;

export const openSkyFlights: FlightsImplementation = {
  async status(b, { now, ask }) {
    const f = bookingFlight(b);
    const callsign = f ? callsignFor(f) : null;
    const { from, to } = bookingAirports(b);
    if (!f || !callsign) return null;
    const leaves = Date.parse(String(b.starts_at));
    const lands = b.ends_at ? Date.parse(String(b.ends_at)) : leaves + 3 * 3_600_000;
    // Near landing, the airport it lands at; else (from 45 minutes before it's due to leave) the one it leaves from.
    const at: "from" | "to" | null = now.getTime() >= lands - 45 * 60_000 ? "to" : now.getTime() >= leaves - 45 * 60_000 && now.getTime() <= leaves + 2 * 3_600_000 ? "from" : null;
    const airport = at === "to" ? (to ? airportByIata(to) : null) : at === "from" ? (from ? airportByIata(from) : null) : null;
    if (!at || !airport) return null;
    const raw = await ask(boxUrl(airport), { cacheKey: `opensky:${airport.icao}`, keepMs: OPENSKY_CACHE_MS, spent });
    return readOpenSky(findState(raw, callsign), at, { flight: f.label, leaves, now, scheduled: b.start_tz ? zonedParts(new Date(leaves), b.start_tz).time : null, terminal: bookedTerminal(b) });
  },
};
