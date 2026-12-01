// Octopus Energy's adapter, read-only (netlify/lib/connectors/octopus-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { octopusAdapter } from "../../netlify/lib/connectors/octopus-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: octopusAdapter });
