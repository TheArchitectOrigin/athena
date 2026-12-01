// Starling's adapter, read-only (netlify/lib/connectors/starling-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { starlingAdapter } from "../../netlify/lib/connectors/starling-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: starlingAdapter });
