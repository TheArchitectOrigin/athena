// OpenSky: its adapter (nothing to read: netlify/lib/connectors/flights-direct.ts) and live flight times (flights,
// ./api.ts). It needs no key, so flights use it with or without an account.
import { defineServer } from "../../netlify/lib/sources";
import { openAdapter } from "../../netlify/lib/connectors/flights-direct";
import { openSkyFlights } from "./api";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: openAdapter({ provider: manifest.id, website: "https://opensky-network.org" }), capabilities: { flights: openSkyFlights } });
