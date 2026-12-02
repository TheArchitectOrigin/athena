/**
 * The flights capability: how a booked flight is running (FlightStatus), what a source can tell (FlightsCapability
 * `has`), and the words that depend on it. Pure: the app, the server and the contract kit (flights.test-kit.ts) all
 * read it.
 *
 * A source provides it by listing `flights` under capabilities in its manifest and implementing FlightsImplementation
 * in its server module. The driver (netlify/lib/live-flights.ts) picks one (lib/capabilities/transit.ts pickOffer),
 * asks it only inside a flight's live window, caches and rate-limits through `ask`, and treats any failure as no
 * answer.
 */
import type { BookingLike } from "../trip-text";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { storageKeyOf } from "../sources/types";
import type { Offer } from "./transit";

export type FlightState = "on_time" | "late" | "delayed" | "cancelled" | "boarding" | "departed" | "landed" | "diverted";
const STATES: readonly FlightState[] = ["on_time", "late", "delayed", "cancelled", "boarding", "departed", "landed", "diverted"];

/** Where a flight is, from one source. */
export interface FlightStatus {
  /** The source's storage key ("opensky"). */
  provider: string;
  /** "BA 432" */
  flight: string;
  state: FlightState;
  /** Minutes late against the booked time: leaving (before it goes), else arriving. 0 when on time or unknown. */
  late: number;
  /** "10:40", the booked departure in the airport's own time. */
  scheduled: string | null;
  /** "11:05" when it's now expected to leave later; null otherwise. */
  expected: string | null;
  /** "13:20", when it's expected to land (or landed), in the arrival airport's time. */
  arrives: string | null;
  gate: string | null;
  terminal: string | null;
  /** The baggage belt, once landed, for a source that knows it. */
  belt: string | null;
  /** When the source was asked (ISO). */
  checked_at: string;
}

/** What a manifest says under capabilities.flights. */
export interface FlightsCapability {
  has: {
    /** It knows gates. */
    gates: boolean;
    /** It knows the timetable, so it can say on time or late before a plane moves. Without it, it only sees a plane once it's moving. */
    schedule: boolean;
    /** It knows terminals. Without it, the terminal comes from the booking. */
    terminal: boolean;
  };
}

/** One JSON request through the driver's cache and rate limits: null when it failed, was refused, or the source is resting. */
export type FlightAsk = (url: string, o: { cacheKey: string; keepMs: number; headers?: Record<string, string>; spent?: (h: Headers) => boolean }) => Promise<unknown | null>;

export interface FlightsImplementation {
  /** How this flight booking is running, or null. Only asked between 3 hours before it leaves and 45 minutes after it lands. */
  status(b: BookingLike & { details?: string }, c: { key: string | null; now: Date; ask: FlightAsk }): Promise<FlightStatus | null>;
}

export type FlightsOffer = Offer<FlightsCapability, FlightsImplementation>;

/** What's wrong with a manifest's capabilities.flights, in words; empty when it's right. */
export function flightsCapabilityProblems(raw: unknown): string[] {
  const has = raw && typeof raw === "object" ? (raw as { has?: unknown }).has : undefined;
  if (!has || typeof has !== "object") return ["capabilities.flights: { has: { gates, schedule, terminal } }"];
  const out: string[] = [];
  for (const k of Object.keys(raw as object)) if (k !== "has") out.push(`capabilities.flights: unknown field ${k}`);
  for (const k of ["gates", "schedule", "terminal"]) if (typeof (has as Record<string, unknown>)[k] !== "boolean") out.push(`capabilities.flights.has.${k}: true or false`);
  for (const k of Object.keys(has)) if (!["gates", "schedule", "terminal"].includes(k)) out.push(`capabilities.flights.has: unknown field ${k}`);
  return out;
}

const hhmm = (v: unknown) => v === null || (typeof v === "string" && /^\d{2}:\d{2}$/.test(v));
const opt = (v: unknown) => v === null || (typeof v === "string" && v.trim().length > 0);

/** A FlightStatus a source returned, checked against what it says it has; null when it isn't one. */
export function readFlightStatus(raw: unknown, has?: FlightsCapability["has"]): FlightStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as FlightStatus;
  if (typeof s.provider !== "string" || typeof s.flight !== "string" || !s.flight.trim() || !STATES.includes(s.state)) return null;
  if (typeof s.late !== "number" || s.late < 0 || !Number.isInteger(s.late) || (s.state === "late" && !s.late)) return null;
  if (![s.scheduled, s.expected, s.arrives].every(hhmm) || ![s.gate, s.terminal, s.belt].every(opt) || Number.isNaN(Date.parse(s.checked_at))) return null;
  if (has && !has.gates && s.gate !== null) return null;
  return s;
}

// ---------- names and words ----------

/** A flights source's name, for "OpenSky, checked at 08:41": its manifest's label, by storage key. */
export function flightSourceName(source: string): string {
  return SOURCE_MANIFESTS.find((m) => storageKeyOf(m.id) === source)?.label ?? source;
}

/** What a flights source has, by storage key; nothing known for one that isn't in the registry. */
export function flightSourceHas(source: string): FlightsCapability["has"] {
  const cap = SOURCE_MANIFESTS.find((m) => storageKeyOf(m.id) === source)?.capabilities.flights as FlightsCapability | undefined;
  return cap?.has ?? { gates: false, schedule: false, terminal: false };
}

/** Why there's no live line for a flight inside its window. Without a timetable a source only sees a plane once it moves. */
export function nothingYet(name: string, has: FlightsCapability["has"]): string {
  return has.schedule ? `${name} has nothing on this flight right now.` : `${name} has nothing on this flight right now. It sees a plane once it's moving, from 45 minutes before it's due to leave.`;
}

/** What Ask should know about where gates and terminals come from. Empty when the source knows both. */
export function sourceNote(name: string, has: FlightsCapability["has"]): string {
  return [has.gates ? "" : `${name} has no gates.`, has.terminal ? "" : "The terminal is the one on the booking."].filter(Boolean).join(" ");
}
