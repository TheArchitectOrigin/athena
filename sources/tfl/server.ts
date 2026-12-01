// The live travel keys' shared adapter: no tools, Athena asks them itself (live-travel-direct.ts). And the journey
// history import: each journey as an entry in the day's commute group (netlify/lib/days/importer.ts).
import { defineServer } from "../../netlify/lib/sources";
import { liveTravelAdapter } from "../../netlify/lib/connectors/live-travel-direct";
import { tflImporter } from "./importer";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: liveTravelAdapter, importer: { importer: tflImporter } });
