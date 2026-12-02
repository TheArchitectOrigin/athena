// Withings: its adapter (./adapter.ts) and the health capability (lib/capabilities/health.ts).
import { defineServer } from "../../netlify/lib/sources";
import { withingsAdapter, withingsHealth } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: withingsAdapter, capabilities: { health: withingsHealth } });
