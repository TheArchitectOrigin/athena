// Open-Meteo: the weather capability, and place search for towns (./api.ts). No adapter: there's no account to read.
import { defineServer } from "../../netlify/lib/sources";
import type { GeocodeImplementation } from "../../lib/capabilities/geocode.server";
import { OPEN_METEO, searchTowns } from "./api";
import manifest from "./manifest";
import "../../lib/capabilities/weather.server";

export const GEOCODE: GeocodeImplementation = { search: (_s, query, c) => searchTowns(query, c.fetch, c.limit) };

export default defineServer(manifest, { capabilities: { weather: OPEN_METEO, geocode: GEOCODE } });
