/**
 * Places visits by day, as the places route takes them (POST /api/places/timeline): from a Google Maps Timeline file
 * read in the browser (sources/google-timeline/parse.ts), and the merge's day boundaries (lib/places-visits.ts).
 * Only the visits leave the device: start, end, coordinates, a place id or name, home or work. Pure.
 */

export interface TimelineVisit {
  /** ISO 8601 instants. */
  start: string;
  end: string;
  lat: number;
  lng: number;
  /** Google's place id ("ChIJ…"), when the export has one. */
  place_id?: string;
  /** Only the older Takeout files carry names. */
  name?: string;
  /** Google's Home and Work labels. */
  kind?: "home" | "work";
}

/** Visits shorter than this aren't places you went (a red light, a slow walk past). */
export const MIN_VISIT_MINUTES = 5;

/** The local day (YYYY-MM-DD) of an instant in a zone. */
export function localDay(iso: string, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export interface TimelineDay {
  date: string;
  visits: TimelineVisit[];
}

/** Visits by the local day each starts on, oldest day first. */
export function groupVisitsByDay(visits: TimelineVisit[], tz: string): TimelineDay[] {
  const by = new Map<string, TimelineVisit[]>();
  for (const v of visits) {
    const d = localDay(v.start, tz);
    const list = by.get(d) ?? [];
    list.push(v);
    by.set(d, list);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, visits: list.sort((a, b) => a.start.localeCompare(b.start)) }));
}

/** Whole days per request: at most `maxDays` days or `maxVisits` visits. */
export function batchVisitDays(days: TimelineDay[], maxDays = 31, maxVisits = 1500): TimelineDay[][] {
  const out: TimelineDay[][] = [];
  let cur: TimelineDay[] = [];
  let n = 0;
  for (const d of days) {
    if (cur.length && (cur.length >= maxDays || n + d.visits.length > maxVisits)) {
      out.push(cur);
      cur = [];
      n = 0;
    }
    cur.push({ date: d.date, visits: d.visits.slice(0, maxVisits) });
    n += Math.min(d.visits.length, maxVisits);
  }
  if (cur.length) out.push(cur);
  return out;
}
