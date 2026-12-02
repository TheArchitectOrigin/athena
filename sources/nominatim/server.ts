// Nominatim's server half: place search and naming a spot (lib/capabilities/geocode.server.ts), through ./api.ts.
import { defineServer } from "../../netlify/lib/sources";
import type { GeocodeImplementation } from "../../lib/capabilities/geocode.server";
import manifest from "./manifest";
import { reverse, search } from "./api";

export const GEOCODE: GeocodeImplementation = {
  search: (_s, query, c) => search(query, c.fetch, c.limit),
  reverse: (_s, lat, lng, c) => reverse(lat, lng, c.fetch),
};

export default defineServer(manifest, { capabilities: { geocode: GEOCODE } });
