// Oura's adapter (netlify/lib/connectors/oura-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { ouraAdapter } from "../../netlify/lib/connectors/oura-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: ouraAdapter });
