/**
 * The transit capabilities: journey times (transit.route), line status (transit.lines) and departure boards
 * (transit.departures). Canonical types, the checks a manifest's data passes, and how Athena picks one source when
 * several could answer. Pure: the app, the server and the contract kit (transit.test-kit.ts) all read it.
 *
 * A source provides one by listing it under capabilities in its manifest (the data below) and implementing it in its
 * server module (the *Implementation shapes). The drivers (netlify/lib/proactive/directions.ts for routes,
 * netlify/lib/live-travel.ts for lines and boards) do the fetching, caching and timeouts, and hand each source an
 * `ask` that returns parsed JSON or null; a source only builds requests and reads answers.
 *
 * Choosing a source (pickOffer): one that covers the place first, then one listed for the owner's country, then a
 * regional source before a global one, then directory order. A source that needs a key and has none isn't offered.
 */
import type { TravelMode } from "../proactive/types";
import { TRAVEL_MODES } from "../proactive/types";
import type { BookingLike } from "../trip-text";
import type { SourceManifest } from "../sources/types";
import { storageKeyOf } from "../sources/types";

export type Spot = { lat: number; lng: number };

/** One JSON request through the driver: its cache, timeout and logging. Null when it failed or couldn't be read. */
export type AskJson = (url: string, init?: RequestInit, cacheKey?: string) => Promise<unknown | null>;

// ---------- choosing a source ----------

/** One source that could answer, with what its manifest says and whether it can be used now. */
export interface Offer<C, I> {
  /** The source's id (its accounts' provider). */
  id: string;
  /** Its storage key: what records carry as `source`. */
  source: string;
  label: string;
  regions: "*" | readonly string[];
  order: number;
  capability: C;
  implementation: I;
  /** The key it's asked with; null for a source that needs none. */
  key: string | null;
}

/** How near an offer is to the owner: listed for their country first, then any regional source, then global ones. */
function nearness(o: Pick<Offer<unknown, unknown>, "regions">, country: string | null): number {
  if (o.regions === "*") return 2;
  return country && o.regions.includes(country) ? 0 : 1;
}

/** Offers in the order they're tried: the owner's country, regional before global, then directory order. */
export function rankOffers<T extends Pick<Offer<unknown, unknown>, "regions" | "order" | "id">>(offers: readonly T[], country: string | null): T[] {
  return [...offers].sort((a, b) => nearness(a, country) - nearness(b, country) || a.order - b.order || a.id.localeCompare(b.id));
}

/** The first offer that fits, in rankOffers order; undefined when none does. */
export function pickOffer<T extends Pick<Offer<unknown, unknown>, "regions" | "order" | "id">>(offers: readonly T[], country: string | null, fits: (o: T) => boolean): T | undefined {
  return rankOffers(offers.filter(fits), country)[0];
}

/** The manifests that list a capability, as offers waiting for their implementation and key. */
export function manifestsWith(manifests: ReadonlyArray<Pick<SourceManifest, "id" | "label" | "regions" | "order" | "capabilities">>, cap: "transit.route" | "transit.lines" | "transit.departures" | "flights" | "weather") {
  return manifests.filter((m) => m.capabilities[cap]).map((m) => ({ id: m.id, source: storageKeyOf(m.id), label: m.label, regions: m.regions, order: m.order, capability: m.capabilities[cap] as unknown }));
}

// ---------- transit.route ----------

/** A journey time, from one planner. */
export interface Route {
  minutes: number;
  mode: TravelMode;
  /** The planner's storage key ("tfl", "google_routes"). */
  source: string;
  /** A drive's answer from its one traffic recheck near the leave time (lib/proactive/travel.ts recheckDue). */
  rechecked?: boolean;
}

/** What a manifest says under capabilities["transit.route"]. */
export interface RouteCapability {
  /** How Leave by names it: "TfL's Journey Planner", "Google Maps". */
  name: string;
  /** The ways of travelling it can time. A drive goes only to a planner that lists it. */
  modes: TravelMode[];
  /** It times a drive in the traffic now, so a drive is asked once more near the leave time. */
  trafficAware?: boolean;
  /** Each request costs the owner money: asked once per event (and a drive once more), kept until it starts. Otherwise refreshed every 10 minutes. */
  billed?: boolean;
}

export interface RouteQuery {
  from: Spot;
  to: Spot;
  /** When the owner needs to be there. */
  arriveBy: Date;
  mode: TravelMode;
}

export interface RouteImplementation {
  /** Does it plan journeys here? Asked for both ends. */
  covers(place: Spot): boolean;
  /** The quickest journey arriving by q.arriveBy, or null. Never throws for a failed request: `ask` gives null. */
  route(q: RouteQuery, key: string | null, ask: AskJson): Promise<Route | null>;
}

export type PlannerOffer = Offer<RouteCapability, RouteImplementation>;

/**
 * Which planner times a journey: one that covers both ends and can time this way of travelling (see pickOffer for
 * the order). "no_key": a drive with no planner that times drives, never public transport instead. null: none, so the
 * distance estimate.
 */
export function pickPlanner(offers: readonly PlannerOffer[], q: Pick<RouteQuery, "from" | "to" | "mode">, country: string | null): PlannerOffer | "no_key" | null {
  const pick = pickOffer(offers, country, (o) => o.capability.modes.includes(q.mode) && o.implementation.covers(q.from) && o.implementation.covers(q.to));
  return pick ?? (q.mode === "drive" ? "no_key" : null);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;

/** What's wrong with a manifest's capabilities["transit.route"], in words; empty when it's right. */
export function routeCapabilityProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ['capabilities["transit.route"]: { name, modes }'];
  const out: string[] = [];
  for (const k of Object.keys(raw)) if (!["name", "modes", "trafficAware", "billed"].includes(k)) out.push(`capabilities["transit.route"]: unknown field ${k}`);
  if (!text(raw.name)) out.push('capabilities["transit.route"].name: how Leave by names it');
  if (!Array.isArray(raw.modes) || !raw.modes.length || raw.modes.some((m) => !(TRAVEL_MODES as readonly unknown[]).includes(m))) out.push(`capabilities["transit.route"].modes: one or more of ${TRAVEL_MODES.join(", ")}`);
  for (const k of ["trafficAware", "billed"]) if (raw[k] !== undefined && typeof raw[k] !== "boolean") out.push(`capabilities["transit.route"].${k}: true or false`);
  if (raw.trafficAware && Array.isArray(raw.modes) && !raw.modes.includes("drive")) out.push('capabilities["transit.route"].trafficAware: only for a planner that times drives');
  return out;
}

// ---------- transit.lines ----------

/** How bad a line is. minor: delays; severe: severe delays, part closed or a reduced service; closed: not running. */
export type LineLevel = "minor" | "severe" | "closed";
export const LINE_LEVELS: readonly LineLevel[] = ["minor", "severe", "closed"];

/** A line that isn't running normally. */
export interface LineStatus {
  /** The source's own id for the line, opaque to everything else. */
  id: string;
  /** "Elizabeth line", "DLR". */
  name: string;
  level: LineLevel;
  /** The source's words, as said: "part suspended", "minor delays". */
  description: string;
  reason: string | null;
}

/** What a manifest says under capabilities["transit.lines"]. */
export interface LinesCapability {
  /** How Athena names it: "TfL". */
  name: string;
  /** The kinds of line it reports on, as the source names them. */
  modes?: string[];
}

export interface LinesImplementation {
  /**
   * The owner's usual lines, busiest first, from the titles of journeys this source's history import wrote (Life log
   * entries whose source is this source's storage key). Pure.
   */
  usualLines(titles: string[]): string[];
  /** Every line not running normally right now, worst first, or null when it couldn't be read. */
  disrupted(key: string | null, ask: AskJson): Promise<LineStatus[] | null>;
}

export type LinesOffer = Offer<LinesCapability, LinesImplementation>;

/** The worst level first. */
export const levelRank = (l: LineLevel): number => LINE_LEVELS.length - LINE_LEVELS.indexOf(l);

/** What's wrong with a manifest's capabilities["transit.lines"], in words; empty when it's right. */
export function linesCapabilityProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ['capabilities["transit.lines"]: { name }'];
  const out: string[] = [];
  for (const k of Object.keys(raw)) if (!["name", "modes"].includes(k)) out.push(`capabilities["transit.lines"]: unknown field ${k}`);
  if (!text(raw.name)) out.push('capabilities["transit.lines"].name: how Athena names it');
  if (raw.modes !== undefined && (!Array.isArray(raw.modes) || raw.modes.some((m) => !text(m)))) out.push('capabilities["transit.lines"].modes: a list of words');
  return out;
}

/** A LineStatus a source returned, checked; null when it isn't one. */
export function readLineStatus(raw: unknown): LineStatus | null {
  if (!isObject(raw) || !text(raw.id) || !text(raw.name) || !(LINE_LEVELS as readonly unknown[]).includes(raw.level) || typeof raw.description !== "string") return null;
  if (raw.reason !== null && typeof raw.reason !== "string") return null;
  return { id: raw.id as string, name: raw.name as string, level: raw.level as LineLevel, description: raw.description, reason: (raw.reason as string | null) || null };
}

// ---------- transit.departures ----------

/** Where a train is, from the departure board at the station it leaves from. */
export interface TrainStatus {
  /** The board's storage key ("national_rail"). Older answers may not carry it. */
  source?: string;
  /** The station codes it leaves from, and the one the booking is to (when known), in the source's own scheme. */
  from: string;
  to: string | null;
  /** The station it leaves from, by name ("London Paddington"), when the source knows it. */
  from_name?: string | null;
  /** "07:10", the booked time. */
  scheduled: string;
  /** "07:22" when the board expects it later; null when on time, cancelled or unknown. */
  expected: string | null;
  /** Minutes late (0 when on time). */
  late: number;
  state: "on_time" | "late" | "delayed" | "cancelled";
  platform: string | null;
  /** Where the booking goes: "Bristol Temple Meads". */
  destination: string;
  /** The source's reason for a delay or cancellation, when it gives one. */
  reason: string | null;
  /** When the board was read (ISO). */
  checked_at: string;
}

/** What a manifest says under capabilities["transit.departures"]. */
export interface DeparturesCapability {
  /** How Athena names it: "National Rail". */
  name: string;
  /** The station codes it uses: "CRS", "EVA", "UIC". */
  stations: string;
}

/** Where a train booking leaves from: its zone, and the owner's country when the booking has no zone. */
export interface DepartureWhere {
  start_tz: string | null;
  country: string | null;
}

export interface DeparturesImplementation {
  /** Does its board cover trains leaving from here? */
  covers(where: DepartureWhere): boolean;
  /** A station's code in its scheme, from a name a booking email or a person wrote. Null when it isn't one station it knows. */
  stationId(name: string | null | undefined): string | null;
  /** The booked train's live status, or null (a station it can't place, not on the board, no answer). */
  status(b: BookingLike, c: { key: string | null; now: Date; ask: AskJson; env: (name: string) => string | undefined }): Promise<TrainStatus | null>;
}

export type DeparturesOffer = Offer<DeparturesCapability, DeparturesImplementation>;

/** What's wrong with a manifest's capabilities["transit.departures"], in words; empty when it's right. */
export function departuresCapabilityProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ['capabilities["transit.departures"]: { name, stations }'];
  const out: string[] = [];
  for (const k of Object.keys(raw)) if (!["name", "stations"].includes(k)) out.push(`capabilities["transit.departures"]: unknown field ${k}`);
  if (!text(raw.name)) out.push('capabilities["transit.departures"].name: how Athena names it');
  if (!text(raw.stations)) out.push('capabilities["transit.departures"].stations: the station codes it uses, like "CRS"');
  return out;
}

const STATES = ["on_time", "late", "delayed", "cancelled"];
const HHMM = /^\d{2}:\d{2}$/;

/** A TrainStatus a source returned, checked; null when it isn't one. */
export function readTrainStatus(raw: unknown): TrainStatus | null {
  if (!isObject(raw)) return null;
  const s = raw as unknown as TrainStatus;
  if (!text(s.from) || (s.to !== null && !text(s.to)) || typeof s.scheduled !== "string" || !HHMM.test(s.scheduled)) return null;
  if (s.expected !== null && (typeof s.expected !== "string" || !HHMM.test(s.expected))) return null;
  if (!STATES.includes(s.state) || typeof s.late !== "number" || s.late < 0 || !Number.isInteger(s.late)) return null;
  if ((s.state === "late") !== s.late > 0) return null;
  if (s.platform !== null && typeof s.platform !== "string") return null;
  if (typeof s.destination !== "string" || (s.reason !== null && typeof s.reason !== "string") || Number.isNaN(Date.parse(s.checked_at))) return null;
  if (s.from_name !== undefined && s.from_name !== null && typeof s.from_name !== "string") return null;
  if (s.source !== undefined && typeof s.source !== "string") return null;
  return s;
}
