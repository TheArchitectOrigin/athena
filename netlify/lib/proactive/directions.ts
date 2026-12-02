/**
 * Leave by's travel time from a live journey planner, when one is set up: a source that provides transit.route
 * (lib/capabilities/transit.ts), today TfL's Journey Planner inside Greater London and Google Maps anywhere.
 *
 *  - Which planner: one that covers both ends and can time the owner's way of travelling (the event's own choice, or
 *    Settings → Notifications), then one listed for the owner's country, then a regional planner before a global one
 *    (pickPlanner). A drive goes only to a planner that times drives (Google, in the traffic now); with none it's
 *    "no_key", and Leave by says how to add one rather than timing it as public transport.
 *  - Otherwise null, and the caller keeps its distance estimate (lib/proactive/travel.ts), labelled as one.
 *
 * Keys come from Sources through travelKey() (netlify/lib/travel-key.ts), else the old environment variables.
 *
 * What leaves Athena: the two coordinates and the arrival time (plus the key). No name, address or event title. A
 * free planner's answer is cached for 10 minutes per event; a billed one's until the event starts (a traffic-aware
 * drive is asked once more when its leave time is 30 minutes away: recheckDue). The cache is the `settings` row
 * `leave_by_route`: minutes, mode and source only, no coordinates. The caller asks only for the next event, within
 * 90 minutes of it, once per 5-minute run.
 */
import { qRaw } from "../../../lib/db";
import type { TravelKeyDeps } from "../travel-key";
import { recheckDue } from "../../../lib/proactive/travel";
import { LEAVE_SPARE_MINUTES } from "../../../lib/proactive/rules";
import type { TravelMode } from "../../../lib/proactive/types";
import { pickPlanner, type AskJson, type PlannerOffer, type Route, type Spot } from "../../../lib/capabilities/transit";
import { offersFor, ownerCountry, type OfferDeps } from "../capability-offers";

export type { Route } from "../../../lib/capabilities/transit";

export const ROUTE_CACHE_MS = 10 * 60_000;
export const ROUTE_WITHIN_MS = 90 * 60_000;
const TIMEOUT_MS = 5_000;

export interface RouteDeps {
  fetch?: typeof fetch;
  now?: Date;
  env?: (name: string) => string | undefined;
  /** The keys stored in Sources; tests pass their own (travel-key.ts). */
  stored?: TravelKeyDeps["stored"];
  /** The planners to choose from; tests pass their own. Defaults to the registry's. */
  sources?: OfferDeps["sources"];
  /** The owner's country; tests pass their own. Defaults to their profile's Region. */
  country?: () => Promise<string | null>;
  cache?: { get(key: string): Promise<{ at: number; route: Route | null; rechecked?: boolean } | null>; set(key: string, v: { at: number; route: Route | null; rechecked?: boolean }): Promise<void> };
}

/** A planner's request: JSON or null, within 5 seconds, never logging the URL (it can hold the key). */
function asker(f: typeof fetch): AskJson {
  return async (url, init = {}) => {
    const host = new URL(url).host;
    try {
      const res = await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        console.error(`Athena leave by: ${host} answered ${res.status}`);
        return null;
      }
      return await res.json();
    } catch (error) {
      console.error(`Athena leave by: ${host} didn't answer`, error instanceof Error ? error.name : "");
      return null;
    }
  };
}

const ROUTE_KEY = "leave_by_route";
/** The real cache: one `settings` row, holding the latest answer per event (no coordinates). */
const dbCache: NonNullable<RouteDeps["cache"]> = {
  async get(key) {
    const [row] = await qRaw<{ value: { key?: string; at?: number; route?: Route | null; rechecked?: boolean } }>(`SELECT value FROM settings WHERE key = $1`, [ROUTE_KEY]);
    return row?.value?.key === key && typeof row.value.at === "number" ? { at: row.value.at, route: row.value.route ?? null, rechecked: row.value.rechecked === true } : null;
  },
  async set(key, v) {
    await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [ROUTE_KEY, JSON.stringify({ key, ...v })]);
  },
};

/** Which planners Leave by has, for Settings → Notifications: any at all, and one that times drives. Yes or no only, never a key. */
export async function journeyPlanners(deps: Pick<RouteDeps, "env" | "stored" | "sources"> = {}): Promise<{ any: boolean; drive: boolean }> {
  const offers = await offersFor("transit.route", deps);
  return { any: offers.length > 0, drive: offers.some((o) => o.capability.modes.includes("drive")) };
}

/** The planner for a journey, reading the owner's country only when two or more could answer. */
async function plannerFor(offers: PlannerOffer[], q: { from: Spot; to: Spot; mode: TravelMode }, deps: RouteDeps): Promise<PlannerOffer | "no_key" | null> {
  const fits = (o: PlannerOffer) => o.capability.modes.includes(q.mode) && o.implementation.covers(q.from) && o.implementation.covers(q.to);
  const country = offers.filter(fits).length > 1 ? await (deps.country ?? ownerCountry)().catch(() => null) : null;
  return pickPlanner(offers, q, country);
}

/**
 * The live route for one event, or null (no planner set up, not within 90 minutes, or the planner didn't answer).
 * `eventKey` keys the cache.
 */
export async function liveRoute(from: Spot, to: Spot, arriveBy: Date, eventKey: string, deps: RouteDeps = {}, how: TravelMode = "transit"): Promise<Route | null | "no_key"> {
  const now = (deps.now ?? new Date()).getTime();
  if (arriveBy.getTime() - now > ROUTE_WITHIN_MS || arriveBy.getTime() <= now) return null;
  const offers = (await offersFor("transit.route", { env: deps.env, stored: deps.stored, now: deps.now, sources: deps.sources })) as PlannerOffer[];
  const planner = await plannerFor(offers, { from, to, mode: how }, deps);
  if (planner === "no_key") return "no_key";
  if (!planner) return null;
  const { billed, trafficAware } = planner.capability;
  const cache = deps.cache ?? dbCache;
  // Each way of travelling is its own answer: changing an event from transit to drive asks again.
  if (how !== "transit") eventKey = `${eventKey}:${how}`;
  const hit = await cache.get(eventKey).catch(() => null);
  const ask = asker(deps.fetch ?? fetch);
  const q = { from, to, arriveBy, mode: how };
  const ours = hit?.route?.source === planner.source;
  // A traffic-aware drive is asked once more, near the leave time: one extra call per event and way of travelling, never more.
  if (trafficAware && hit && ours && recheckDue(hit, arriveBy.getTime(), now, LEAVE_SPARE_MINUTES)) {
    const fresh = await planner.implementation.route(q, planner.key, ask).catch(() => null);
    // No answer: keep the first one, and don't ask again.
    const route = fresh ? { ...fresh, rechecked: true } : hit.route;
    await cache.set(eventKey, { at: now, route, rechecked: true }).catch(() => undefined);
    return route;
  }
  // A free planner's answer is refreshed every 10 minutes. A billed one is asked once per event (and a drive once more, above) and kept until it starts.
  if (hit && (now - hit.at < ROUTE_CACHE_MS || (billed && (hit.route === null || ours)))) return hit.route;
  const route = await planner.implementation.route(q, planner.key, ask).catch(() => null);
  await cache.set(eventKey, { at: now, route }).catch(() => undefined);
  return route;
}
