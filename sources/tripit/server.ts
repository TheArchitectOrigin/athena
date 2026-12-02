// TripIt's adapter (sources/tripit/adapter.ts).
import { defineServer } from "../../netlify/lib/sources";
import { tripitAdapter } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: tripitAdapter });
