// Whoop: its adapter (./adapter.ts) and the health capability (lib/capabilities/health.ts).
import { defineServer } from "../../netlify/lib/sources";
import { whoopAdapter, whoopHealth } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: whoopAdapter, capabilities: { health: whoopHealth } });
