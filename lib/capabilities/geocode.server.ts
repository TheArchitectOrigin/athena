/**
 * Place search, the server half: every source whose connections provide "geocode" hands defineServer one of these.
 * lib/places-visits.ts and lib/weather.ts ask geocoders() for the sources to try, in the owner's order.
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";
import type { GeoHit, SpotFound } from "./geocode";

export interface GeocodeImplementation {
  /**
   * Where an address, a place or a town is, best first; [] when it's nowhere. Only `query` is sent. Throws GeocodeBusy
   * (./geocode.ts) when the source is refusing for now.
   */
  search(s: OpenSettings, query: string, c: { fetch: typeof fetch; limit?: number }): Promise<GeoHit[]>;
  /** What's at a spot, to name a stop; null when it knows nothing there. Throws GeocodeBusy. */
  reverse?(s: OpenSettings, lat: number, lng: number, c: { fetch: typeof fetch }): Promise<SpotFound | null>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    geocode: GeocodeImplementation;
  }
}

export interface Geocoder {
  id: string;
  impl: GeocodeImplementation;
  settings: OpenSettings;
}

/** The place-search sources to try, in order: the owner's pick, then its backup. `reverse`: only those that name spots. */
export async function geocoders(opts: { reverse?: boolean } = {}): Promise<Geocoder[]> {
  const { useService } = await import("../../netlify/lib/source-settings");
  const found = await useService("geocode", { fallback: true, need: opts.reverse ? (_m, impl) => !!impl.reverse : undefined });
  return found.map((x) => ({ id: x.manifest.id, impl: x.impl, settings: x.settings }));
}
