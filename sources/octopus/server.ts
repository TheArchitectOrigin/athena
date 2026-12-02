// Octopus Energy: its adapter (./adapter.ts), read-only, and the energy capability (lib/capabilities/energy.ts).
import { defineServer } from "../../netlify/lib/sources";
import { octopusAdapter, octopusEnergy } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: octopusAdapter, capabilities: { energy: octopusEnergy } });
