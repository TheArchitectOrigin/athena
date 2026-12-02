/**
 * The sources that can answer a live capability right now (transit.route, transit.lines, transit.departures, flights,
 * weather): each manifest that lists it, with its server module's implementation and the key it's asked with. A
 * source that needs a key and has none isn't offered; one whose connection signs in with nothing (OpenSky) always is.
 * The drivers choose among them with lib/capabilities/transit.ts pickOffer.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf, type CapabilityImplementations } from "./sources";
import { travelKey, type TravelKeyDeps } from "./travel-key";
import { loadOwnerRegion } from "../../lib/profile";
import { manifestsWith, pickOffer, type Offer, type Spot } from "../../lib/capabilities/transit";
import type { CapabilityId } from "../../lib/sources/types";
import { pickWeather, type WeatherOffer } from "../../lib/capabilities/weather";
import "../../lib/capabilities/transit.server";
import "../../lib/capabilities/flights.server";
import "../../lib/capabilities/weather.server";

type LiveCapability = "transit.route" | "transit.lines" | "transit.departures" | "flights" | "weather";

/** What a manifest says under each capability. */
interface CapabilityData {
  "transit.route": import("../../lib/capabilities/transit").RouteCapability;
  "transit.lines": import("../../lib/capabilities/transit").LinesCapability;
  "transit.departures": import("../../lib/capabilities/transit").DeparturesCapability;
  flights: import("../../lib/capabilities/flights").FlightsCapability;
  weather: import("../../lib/capabilities/weather").WeatherCapability;
}

export type LiveOffer<K extends LiveCapability> = Offer<CapabilityData[K], CapabilityImplementations[K]>;

export interface OfferDeps extends TravelKeyDeps {
  /** The sources to read; tests pass their own. Defaults to the registry. */
  sources?: Array<Omit<LiveOffer<LiveCapability>, "key"> & { needsKey: boolean }>;
}

/** The registry's sources for a capability: manifest, implementation, and whether a key is needed. */
export function registered<K extends LiveCapability>(cap: K): Array<Omit<LiveOffer<K>, "key"> & { needsKey: boolean }> {
  return manifestsWith(SOURCE_MANIFESTS, cap).flatMap((m) => {
    const implementation = capabilityOf(
      SOURCE_SERVERS.find((s) => s.id === m.id),
      cap,
    );
    if (!implementation) return [];
    const conns = SOURCE_MANIFESTS.find((x) => x.id === m.id)!.connections.filter((c) => (c.provides as readonly CapabilityId[]).includes(cap));
    return [{ ...m, capability: m.capability as CapabilityData[K], implementation, needsKey: !conns.some((c) => c.auth === "none") }];
  });
}

/** Every source that can answer `cap` now, each with its key (null for one that needs none). */
export async function offersFor<K extends LiveCapability>(cap: K, deps: OfferDeps = {}): Promise<LiveOffer<K>[]> {
  const list = (deps.sources as Array<Omit<LiveOffer<K>, "key"> & { needsKey: boolean }> | undefined) ?? registered(cap);
  const keyDeps = { env: deps.env, stored: deps.stored, now: deps.now };
  const out = await Promise.all(
    list.map(async ({ needsKey, ...o }) => {
      if (!needsKey) return { ...o, key: null } as LiveOffer<K>;
      const key = await travelKey(o.id, keyDeps);
      return key ? ({ ...o, key } as LiveOffer<K>) : null;
    }),
  );
  return out.filter((o): o is LiveOffer<K> => o !== null);
}

/** The owner's country (their profile's Region answer), or null. Read only when a choice needs it. */
export async function ownerCountry(): Promise<string | null> {
  return (await loadOwnerRegion())?.country ?? null;
}

/**
 * The first offer that fits, the owner's country read only when more than one does. `country`: tests pass their own.
 */
export async function chooseOffer<T extends Offer<unknown, unknown>>(offers: readonly T[], fits: (o: T) => boolean, country?: () => Promise<string | null>): Promise<T | undefined> {
  const fitting = offers.filter(fits);
  if (fitting.length < 2) return fitting[0];
  return pickOffer(fitting, await (country ?? ownerCountry)().catch(() => null), () => true);
}

/** The weather source for a spot: the first that covers it (pickWeather), or null when none does. */
export async function weatherSourceFor(spot: Spot, deps: OfferDeps = {}): Promise<WeatherOffer | null> {
  const covering = (await offersFor("weather", deps)).filter((o) => o.implementation.covers(spot));
  if (covering.length < 2) return covering[0] ?? null;
  return pickWeather(covering, spot, await ownerCountry().catch(() => null)) ?? null;
}

/** The weather source that finds towns by name: the first, in pickOffer's order, that can. Null when none can. */
export async function townFinder(deps: OfferDeps = {}): Promise<WeatherOffer | null> {
  const offers = await offersFor("weather", deps);
  return (await chooseOffer(offers, (o) => !!o.implementation.geocode)) ?? null;
}
