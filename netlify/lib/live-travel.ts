/**
 * Live trains and lines: the drivers for transit.departures and transit.lines (lib/capabilities/transit.ts).
 *
 *  - Departures: for a train booking leaving in the next 3 hours, the board of a source that covers where it leaves
 *    from (DeparturesImplementation.covers), chosen like every live source (pickOffer). Today National Rail, for
 *    trains in Great Britain.
 *  - Lines: the owner's usual lines (from the source's own journey history) that aren't running normally. Today TfL.
 *
 * Keys come from Sources through travelKey() (travel-key.ts), or else the old environment variables. Without one,
 * that half is off and every call returns null: never an error, and the push, briefing and card say what they said
 * before. Answers are cached in memory for 2 minutes, each request gives up after 4 seconds, and any failure (a
 * timeout, a 5xx, an answer that can't be read) is null too.
 *
 * Nothing personal is sent: station codes, a time window and the key. No storage beyond the cache; no tables.
 */

import type { BookingLike } from "../../lib/trip-text";
import { liveCandidate, type LineStatus, type TrainStatus } from "../../lib/live-travel-text";
import type { AskJson, DeparturesOffer, LinesOffer } from "../../lib/capabilities/transit";
import { knownTravelKey, readEnv, type TravelKeyDeps } from "./travel-key";
import { chooseOffer, offersFor, ownerCountry, type OfferDeps } from "./capability-offers";
import { SOURCE_MANIFESTS } from "../../sources/index";

export type { LineStatus, TrainStatus } from "../../lib/live-travel-text";

export const TIMEOUT_MS = 4_000;
export const CACHE_MS = 2 * 60_000;

export interface LiveDeps {
  fetch?: typeof fetch;
  now?: Date;
  /** Reads an environment variable; tests pass their own. */
  env?: (name: string) => string | undefined;
  /** The keys stored in Sources; tests pass their own (travel-key.ts). */
  stored?: TravelKeyDeps["stored"];
  /** The sources to choose from; tests pass their own. Defaults to the registry's. */
  sources?: OfferDeps["sources"];
  /** The owner's country; tests pass their own. Defaults to their profile's Region. */
  country?: () => Promise<string | null>;
}

const offerDeps = (deps: LiveDeps): OfferDeps => ({ env: deps.env, stored: deps.stored, now: deps.now, sources: deps.sources });

/** The registry's sources for a capability that take a key, for answering without waiting. */
const keyedFor = (cap: "transit.lines" | "transit.departures") => SOURCE_MANIFESTS.filter((m) => m.capabilities[cap] && m.connections.some((c) => c.auth === "token" && (c.provides as string[]).includes(cap))).map((m) => m.id);

/**
 * Which halves are switched on, without waiting: the environment's keys, and stored ones this instance has read
 * lately (travel-key.ts primeTravelKeys). liveTravelReady reads the stored keys first.
 */
export function liveTravelConfigured(deps: Pick<LiveDeps, "env"> = {}): { trains: boolean; lines: boolean } {
  return { trains: keyedFor("transit.departures").some((id) => knownTravelKey(id, deps)), lines: keyedFor("transit.lines").some((id) => knownTravelKey(id, deps)) };
}

/** Which halves are switched on, stored keys included. */
export async function liveTravelReady(deps: LiveDeps = {}): Promise<{ trains: boolean; lines: boolean }> {
  const [trains, lines] = await Promise.all([offersFor("transit.departures", offerDeps(deps)), offersFor("transit.lines", offerDeps(deps))]);
  return { trains: trains.length > 0, lines: lines.length > 0 };
}

// ---------- the cache ----------

const cache = new Map<string, { at: number; value: unknown }>();

/** For tests: start from nothing. */
export function clearLiveCache(): void {
  cache.clear();
}

/** A source's request: JSON or null, cached 2 minutes under cacheKey, never logging the URL (it can hold the key). */
function asker(deps: LiveDeps): AskJson {
  return async (url, init = {}, cacheKey) => {
    const now = (deps.now ?? new Date()).getTime();
    const hit = cacheKey ? cache.get(cacheKey) : undefined;
    if (hit && now - hit.at < CACHE_MS) return hit.value;
    const host = new URL(url).host;
    try {
      const res = await (deps.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        console.error(`Athena live travel: ${host} answered ${res.status}`);
        return null;
      }
      const value = (await res.json()) as unknown;
      if (cache.size > 200) cache.clear();
      if (cacheKey) cache.set(cacheKey, { at: now, value });
      return value;
    } catch (error) {
      console.error(`Athena live travel: ${host} didn't answer`, error instanceof Error ? error.name : "");
      return null;
    }
  };
}

// ---------- departures ----------

/** The departures source for a booking: one that covers where it leaves from. */
async function boardFor(b: BookingLike, deps: LiveDeps): Promise<DeparturesOffer | undefined> {
  const offers = await offersFor("transit.departures", offerDeps(deps));
  if (!offers.length) return undefined;
  // The owner's country counts only for a booking with no zone, or between two boards: read it only then.
  let country: Promise<string | null> | null = null;
  const ownerIn = () => (country ??= (deps.country ?? ownerCountry)().catch(() => null));
  const where = { start_tz: b.start_tz ?? null, country: b.start_tz && offers.length === 1 ? null : await ownerIn() };
  return chooseOffer(offers, (o) => o.implementation.covers(where), ownerIn);
}

/**
 * Live status for a train booking, or null: no key, not a train leaving in the next 3 hours, no board covers it, a
 * station it can't place, the service isn't on the board, or the board didn't answer. Sends station codes and a window.
 */
export async function trainStatus(b: BookingLike, deps: LiveDeps = {}): Promise<TrainStatus | null> {
  const now = deps.now ?? new Date();
  if (!liveCandidate(b, now)) return null;
  const board = await boardFor(b, deps);
  if (!board) return null;
  return board.implementation.status(b, { key: board.key, now, ask: asker(deps), env: deps.env ?? readEnv }).catch(() => null);
}

/** The name of the board a booking would be read from ("National Rail"), or null when none covers it. */
export async function boardName(b: BookingLike, deps: LiveDeps = {}): Promise<string | null> {
  return (await boardFor(b, deps).catch(() => undefined))?.capability.name ?? null;
}

// ---------- lines ----------

/** The lines source: the one for the owner's country first. */
async function linesSource(deps: LiveDeps): Promise<LinesOffer | undefined> {
  return chooseOffer(await offersFor("transit.lines", offerDeps(deps)), () => true, deps.country);
}

/** Every line not running normally right now, or null (no key, or the source didn't answer). */
export async function lineStatuses(deps: LiveDeps = {}): Promise<LineStatus[] | null> {
  const src = await linesSource(deps);
  if (!src) return null;
  return src.implementation.disrupted(src.key, asker(deps)).catch(() => null);
}

/** The lines source's storage key and its usual lines from journey titles, or null when there's none. */
export async function usualLines(titlesOf: (source: string) => Promise<string[]>, deps: LiveDeps = {}): Promise<string[] | null> {
  const src = await linesSource(deps);
  if (!src) return null;
  return src.implementation.usualLines(await titlesOf(src.source));
}

/** The owner's lines that aren't running normally, in the order given (busiest first). Empty when all's well or we can't tell. */
export async function commuteDisruptions(lineIds: string[], deps: LiveDeps = {}): Promise<LineStatus[]> {
  if (!lineIds.length) return [];
  const all = await lineStatuses(deps);
  if (!all) return [];
  return lineIds.flatMap((id) => all.filter((l) => l.id === id));
}
