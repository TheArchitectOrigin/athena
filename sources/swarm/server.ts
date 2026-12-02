// Swarm's adapter, read-only over Foursquare's API (sources/swarm/adapter.ts).
import { defineServer } from "../../netlify/lib/sources";
import { swarmAdapter } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: swarmAdapter });
