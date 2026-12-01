// Strava: its adapter (./adapter.ts) and the health capability (lib/capabilities/health.ts).
import { defineServer } from "../../netlify/lib/sources";
import { stravaAdapter, stravaHealth } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: stravaAdapter, capabilities: { health: stravaHealth } });
