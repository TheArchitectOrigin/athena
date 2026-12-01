// Habitify's adapter, read-only (netlify/lib/connectors/habitify-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { habitifyAdapter } from "../../netlify/lib/connectors/habitify-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: habitifyAdapter });
