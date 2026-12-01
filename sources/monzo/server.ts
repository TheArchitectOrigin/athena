// Monzo's adapter, read-only (netlify/lib/connectors/monzo-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { monzoAdapter } from "../../netlify/lib/connectors/monzo-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: monzoAdapter });
