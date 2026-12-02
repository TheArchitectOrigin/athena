/**
 * TfL's Unified API, as Athena asks it: the Journey Planner for Leave by inside Greater London (transit.route), and
 * every Tube, Elizabeth line, Overground and DLR line's status in one request (transit.lines), filtered in Athena so
 * not even the line ids leave it. The drivers fetch (netlify/lib/proactive/directions.ts, netlify/lib/live-travel.ts);
 * this file builds the requests and reads the answers.
 *
 * What leaves Athena: two coordinates and an arrival time for a journey; nothing for the line status. And the key.
 */
import type { AskJson, LineLevel, LineStatus, LinesImplementation, Route, RouteImplementation, Spot } from "../../lib/capabilities/transit";
import type { TravelMode } from "../../lib/proactive/types";
import { busiestLines, TFL_LINES } from "./lines";

export const TFL_JOURNEY_URL = "https://api.tfl.gov.uk/Journey/JourneyResults";
export const TFL_STATUS_URL = "https://api.tfl.gov.uk/Line/Mode/tube,elizabeth-line,overground,dlr/Status";
export const TFL_CHECK_URL = "https://api.tfl.gov.uk/Line/victoria/Status";

// ---------- the Journey Planner ----------

/** Greater London, roughly: the area TfL's planner covers. */
export const inLondon = (p: Spot) => p.lat > 51.28 && p.lat < 51.7 && p.lng > -0.52 && p.lng < 0.34;

const fixed = (n: number) => n.toFixed(5);

/** London's wall clock, which the planner wants: "yyyyMMdd" and "HHmm". */
function londonClock(at: Date): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}${p.month}${p.day}`, time: `${p.hour}${p.minute}` };
}

/** A JourneyResults answer → the quickest journey. */
export function readTfl(raw: unknown): Route | null {
  const journeys = (raw as { journeys?: Array<{ duration?: number; legs?: Array<{ mode?: { id?: string } }> }> })?.journeys;
  if (!Array.isArray(journeys)) return null;
  const best = journeys.filter((j) => typeof j.duration === "number" && j.duration > 0).sort((a, b) => a.duration! - b.duration!)[0];
  if (!best) return null;
  const walk = (best.legs ?? []).every((l) => l.mode?.id === "walking");
  return { minutes: Math.round(best.duration!), mode: walk ? "walk" : "transit", source: "tfl" };
}

const MODES: Partial<Record<TravelMode, string>> = { walk: "walking", cycle: "cycle" };

export const tflRoute: RouteImplementation = {
  covers: inLondon,
  async route(q, key, ask: AskJson) {
    const url = new URL(`${TFL_JOURNEY_URL}/${fixed(q.from.lat)},${fixed(q.from.lng)}/to/${fixed(q.to.lat)},${fixed(q.to.lng)}`);
    const { date, time } = londonClock(q.arriveBy);
    url.searchParams.set("date", date);
    url.searchParams.set("time", time);
    url.searchParams.set("timeIs", "Arriving");
    url.searchParams.set("mode", MODES[q.mode] ?? "walking,tube,bus,dlr,overground,elizabeth-line,national-rail,tram");
    url.searchParams.set("app_key", key ?? "");
    const r = readTfl(await ask(url.toString(), { headers: { Accept: "application/json" } }));
    return r && MODES[q.mode] ? { ...r, mode: q.mode } : r;
  },
};

// ---------- line status ----------

interface TflLine {
  id?: string;
  name?: string;
  lineStatuses?: Array<{ statusSeverity?: number; statusSeverityDescription?: string; reason?: string }>;
}

/** Good Service, No Issues and Information aren't worth a line. */
const FINE = new Set([10, 18, 19]);
/** Closed, Suspended, Planned Closure, Not Running, Service Closed. */
const CLOSED = new Set([1, 2, 4, 16, 20]);
/** Part Suspended, Part Closure, Severe Delays, Reduced Service, Bus Service, Part Closed, Diverted. */
const SEVERE = new Set([3, 5, 6, 7, 8, 11, 15]);

/** TfL's severity number (lower is worse) as a level. Minor Delays and anything else not fine is minor. */
export const levelOf = (severity: number): LineLevel => (CLOSED.has(severity) ? "closed" : SEVERE.has(severity) ? "severe" : "minor");

/** Each line in TfL's answer that isn't running normally, each by its worst status. */
export function readLines(raw: unknown): LineStatus[] {
  if (!Array.isArray(raw)) return [];
  const out: LineStatus[] = [];
  for (const line of raw as TflLine[]) {
    if (!line?.id || !Array.isArray(line.lineStatuses)) continue;
    const bad = line.lineStatuses.filter((s) => typeof s.statusSeverity === "number" && !FINE.has(s.statusSeverity)).sort((a, b) => a.statusSeverity! - b.statusSeverity!);
    if (!bad.length) continue;
    const worst = bad[0];
    out.push({
      id: line.id,
      name: TFL_LINES[line.id] ?? (line.name && !/\bline$|^DLR$/i.test(line.name) ? `${line.name} line` : line.name ?? line.id),
      level: levelOf(worst.statusSeverity!),
      description: (worst.statusSeverityDescription ?? "disrupted").toLowerCase(),
      reason: worst.reason?.trim() || null,
    });
  }
  return out;
}

export const tflLines: LinesImplementation = {
  usualLines: (titles) => busiestLines(titles),
  async disrupted(key, ask) {
    const url = new URL(TFL_STATUS_URL);
    url.searchParams.set("app_key", key ?? "");
    const raw = await ask(url.toString(), { headers: { Accept: "application/json" } }, "tfl:status");
    return raw === null ? null : readLines(raw);
  },
};

// ---------- the key check ----------

/** One line's status (the Victoria line), a GET with the app key. */
export function tflCheck(key: string): { url: string; init: RequestInit } {
  const url = new URL(TFL_CHECK_URL);
  url.searchParams.set("app_key", key);
  return { url: url.toString(), init: { headers: { Accept: "application/json" } } };
}
