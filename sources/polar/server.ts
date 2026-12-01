// Polar: its adapter (./adapter.ts) and the health capability (lib/capabilities/health.ts).
import { defineServer } from "../../netlify/lib/sources";
import { polarAdapter, polarHealth } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: polarAdapter, capabilities: { health: polarHealth } });
