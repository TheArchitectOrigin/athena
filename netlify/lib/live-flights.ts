/**
 * Live flights: the driver for the flights capability (lib/capabilities/flights.ts). A source that provides it
 * answers "how is this flight booking running?"; flightStatus asks the one in use (flightSource: chosen like every
 * live source, pickOffer). Today that's OpenSky (sources/opensky/), which needs no key.
 *
 * Everything goes through publicFetch (the SSRF guard: https only, every address checked as it's connected). Answers
 * are cached in memory for as long as the source says, each request gives up after 5 seconds, and when a source says
 * slow down (429, or its own `spent` check on the headers) it's left alone until it says to try again. Any failure is
 * null: the strip says "Live times unavailable" and the push goes as it would have.
 */

import type { BookingLike } from "../../lib/trip-text";
import { flightCandidate, type FlightStatus } from "../../lib/flight-text";
import type { FlightAsk, FlightsOffer } from "../../lib/capabilities/flights";
import { publicFetch } from "./connectors/icons";
import { chooseOffer, offersFor, type OfferDeps } from "./capability-offers";

export type { FlightStatus } from "../../lib/flight-text";

export const TIMEOUT_MS = 5_000;

export interface FlightDeps {
  fetch?: (input: string | URL, init?: RequestInit) => Promise<Response>;
  now?: Date;
  /** The sources to choose from; tests pass their own. Defaults to the registry's. */
  sources?: OfferDeps["sources"];
  env?: OfferDeps["env"];
  stored?: OfferDeps["stored"];
  /** The owner's country; tests pass their own. Defaults to their profile's Region. */
  country?: () => Promise<string | null>;
}

/** The flights source in use: its storage key and how to ask it. */
export interface FlightProvider {
  id: string;
  status(b: BookingLike & { details?: string }, deps: FlightDeps & { now: Date }): Promise<FlightStatus | null>;
}

// ---------- cache and limits ----------

const cache = new Map<string, { at: number; value: unknown }>();
/** Source → when to ask again after it said slow down. */
const resting = new Map<string, number>();

/** For tests: start from nothing. */
export function clearFlightCache(): void {
  cache.clear();
  resting.clear();
}

function asker(source: string, deps: FlightDeps & { now: Date }): FlightAsk {
  return async (url, { cacheKey, keepMs, headers = {}, spent }) => {
    const now = deps.now.getTime();
    const hit = cache.get(cacheKey);
    if (hit && now - hit.at < keepMs) return hit.value;
    if ((resting.get(source) ?? 0) > now) return null;
    const host = new URL(url).host;
    try {
      const res = await (deps.fetch ?? publicFetch)(url, { headers: { Accept: "application/json", ...headers }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 429 || spent?.(res.headers)) {
        const after = Number(res.headers.get("x-rate-limit-retry-after-seconds") ?? res.headers.get("retry-after"));
        resting.set(source, now + (Number.isFinite(after) && after > 0 ? after * 1000 : 15 * 60_000));
        if (res.status === 429) {
          console.error(`Athena live flights: ${host} asked to slow down`);
          await res.body?.cancel();
          return null;
        }
      }
      if (!res.ok) {
        console.error(`Athena live flights: ${host} answered ${res.status}`);
        await res.body?.cancel();
        if (res.status === 404) cache.set(cacheKey, { at: now, value: null });
        return null;
      }
      if (res.status === 204) {
        cache.set(cacheKey, { at: now, value: null });
        return null;
      }
      const value = (await res.json()) as unknown;
      if (cache.size > 200) cache.clear();
      cache.set(cacheKey, { at: now, value });
      return value;
    } catch (error) {
      console.error(`Athena live flights: ${host} didn't answer`, error instanceof Error ? error.name : "");
      return null;
    }
  };
}

/** A registered source as the provider flights use. */
export function providerOf(o: FlightsOffer): FlightProvider {
  return { id: o.source, status: (b, deps) => o.implementation.status(b, { key: o.key, now: deps.now, ask: asker(o.source, deps) }) };
}

/** The flights source in use: one listed for the owner's country first, regional before global. Null when there's none. */
export async function flightSource(deps: FlightDeps = {}): Promise<FlightProvider | null> {
  const offers = (await offersFor("flights", { env: deps.env, stored: deps.stored, now: deps.now, sources: deps.sources })) as FlightsOffer[];
  const o = await chooseOffer(offers, () => true, deps.country);
  return o ? providerOf(o) : null;
}

/**
 * Live status for a flight booking, or null: not a flight between 3 hours before and 45 minutes after it lands, no
 * flight number, an airport the source can't place, no flights source, or it has nothing. Never throws.
 */
export async function flightStatus(b: BookingLike & { details?: string }, deps: FlightDeps = {}, provider?: FlightProvider | null): Promise<FlightStatus | null> {
  const now = deps.now ?? new Date();
  if (!flightCandidate(b, now)) return null;
  try {
    const p = provider === undefined ? await flightSource(deps) : provider;
    return p ? await p.status(b, { ...deps, now }) : null;
  } catch {
    return null;
  }
}
