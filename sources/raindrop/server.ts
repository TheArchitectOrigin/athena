// Raindrop.io's adapter (netlify/lib/connectors/raindrop-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { raindropAdapter } from "../../netlify/lib/connectors/raindrop-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: raindropAdapter });
