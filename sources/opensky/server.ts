// OpenSky's adapter: no tools, Athena asks it itself (netlify/lib/connectors/flights-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { flightsAdapter } from "../../netlify/lib/connectors/flights-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: flightsAdapter });
