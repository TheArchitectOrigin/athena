// The live travel keys' shared adapter: no tools, Athena asks them itself (live-travel-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { liveTravelAdapter } from "../../netlify/lib/connectors/live-travel-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: liveTravelAdapter });
