/**
 * National Rail's Live Departure Board on the Rail Data Marketplace (Darwin, National Rail's own feed), as Athena
 * asks it for a train booking (transit.departures): the board at the station it leaves from, filtered to trains
 * calling where it's going, and the service at the booked time. Picked over Realtime Trains because it's the official
 * source, free with commercial use allowed, versioned (20220120) and answers "this station, these minutes" with one
 * GET and only station codes.
 *
 * It covers trains leaving in Great Britain: a booking in the UK's zone, or with no zone at all for an owner who
 * isn't elsewhere. Stations are CRS codes (./stations.ts).
 *
 * What leaves Athena: two station codes, a time window and the key. The driver fetches and caches
 * (netlify/lib/live-travel.ts).
 */
import type { DeparturesImplementation, TrainStatus } from "../../lib/capabilities/transit";
import { zonedParts } from "../../lib/dates";
import type { BookingLike } from "../../lib/trip-text";
import { crsFor, stationName } from "./stations";

/** The Live Departure Board on the Rail Data Marketplace. ATHENA_RDM_URL replaces it if the product page gives another. */
export const RDM_BOARD_URL = "https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepartureBoard";
const ZONE = "Europe/London";

interface BoardService {
  std?: string;
  etd?: string;
  platform?: string;
  isCancelled?: boolean;
  cancelReason?: string | null;
  delayReason?: string | null;
  destination?: Array<{ locationName?: string; crs?: string }>;
}

const HHMM = /^(\d{2}):(\d{2})$/;
const minutes = (t: string) => {
  const m = HHMM.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** The board's answer for one service, as a status. */
export function readService(s: BoardService, ctx: { from: string; to: string | null; destination: string; checkedAt: Date }): TrainStatus | null {
  const scheduled = s.std ?? "";
  const std = minutes(scheduled);
  if (std === null) return null;
  const etd = (s.etd ?? "").trim();
  const base = { source: "national_rail", from: ctx.from, to: ctx.to, from_name: stationName(ctx.from), scheduled, platform: s.platform?.trim() || null, destination: ctx.destination, checked_at: ctx.checkedAt.toISOString() };
  if (s.isCancelled || /^cancel/i.test(etd)) return { ...base, expected: null, late: 0, state: "cancelled", platform: null, reason: s.cancelReason ?? null };
  const reason = s.delayReason ?? null;
  const exp = minutes(etd);
  if (exp !== null) {
    // Across midnight: 23:55 expected 00:07 is 12 minutes late; anything "earlier" by hours is the next day's wrap.
    const diff = (exp - std + 1440) % 1440;
    const late = diff > 720 ? 0 : diff;
    return late > 0 ? { ...base, expected: etd, late, state: "late", reason } : { ...base, expected: null, late: 0, state: "on_time", reason: null };
  }
  if (/^on time$/i.test(etd)) return { ...base, expected: null, late: 0, state: "on_time", reason: null };
  if (/^delayed$/i.test(etd)) return { ...base, expected: null, late: 0, state: "delayed", reason };
  // "No report", "Starts here" or nothing: we can't say, so we say nothing.
  return null;
}

/** The station codes a train booking runs between, from its place (then its city) names. */
export function bookingStations(b: Pick<BookingLike, "start_place" | "start_city" | "end_place" | "end_city">): { from: string | null; to: string | null } {
  return { from: crsFor(b.start_place) ?? crsFor(b.start_city), to: crsFor(b.end_place) ?? crsFor(b.end_city) };
}

/** The booked departure as the board shows it: "07:10", UK time. */
export function boardTime(b: BookingLike): string | null {
  if (!b.starts_at) return null;
  return zonedParts(new Date(typeof b.starts_at === "string" ? b.starts_at : b.starts_at.toISOString()), ZONE).time;
}

/** The booking's own name for where it's going, else the board's. */
export function destinationName(b: Pick<BookingLike, "end_place" | "end_city">, to: string | null, board: string | null): string {
  return (to && stationName(to)) || b.end_place.trim() || board || b.end_city.trim() || "";
}

export const nationalRailDepartures: DeparturesImplementation = {
  // Trains leaving in Great Britain. A booking with no zone counts unless the owner lives in another country.
  covers: ({ start_tz, country }) => (start_tz ? start_tz === ZONE : !country || country === "GB"),
  stationId: crsFor,
  async status(b, { key, now, ask, env }) {
    const { from, to } = bookingStations(b);
    const time = boardTime(b);
    if (!from || !time) return null;
    // The board looks timeOffset minutes ahead for timeWindow minutes (each -120..120). Ten-minute steps keep the cache useful.
    const ahead = (Date.parse(String(b.starts_at)) - now.getTime()) / 60_000;
    const offset = Math.max(-120, Math.min(120, Math.floor((ahead - 20) / 10) * 10));
    const url = new URL(`${env("ATHENA_RDM_URL")?.trim() || RDM_BOARD_URL}/${from}`);
    url.searchParams.set("numRows", "20");
    if (to && to !== from) {
      url.searchParams.set("filterCrs", to);
      url.searchParams.set("filterType", "to");
    }
    url.searchParams.set("timeOffset", String(offset));
    url.searchParams.set("timeWindow", "60");
    const board = (await ask(url.toString(), { headers: { "x-apikey": key ?? "", Accept: "application/json" } }, `rdm:${from}:${to ?? ""}:${offset}`)) as { trainServices?: BoardService[] | null } | null;
    const services = board?.trainServices;
    if (!Array.isArray(services)) return null;
    // The booked time exactly; else the nearest within 2 minutes (an email that rounded).
    const want = minutes(time)!;
    const near = services
      .map((s) => ({ s, d: Math.abs((minutes(s.std ?? "") ?? -999) - want) }))
      .filter((x) => x.d <= 2)
      .sort((x, y) => x.d - y.d)[0];
    if (!near) return null;
    const boardDestination = near.s.destination?.[0]?.locationName ?? null;
    return readService(near.s, { from, to, destination: destinationName(b, to, boardDestination), checkedAt: now });
  },
};

/** One row of King's Cross's board, key in the x-apikey header. */
export function nationalRailCheck(key: string): { url: string; init: RequestInit } {
  const url = new URL(`${RDM_BOARD_URL}/KGX`);
  url.searchParams.set("numRows", "1");
  return { url: url.toString(), init: { headers: { "x-apikey": key, Accept: "application/json" } } };
}
