// Readwise's adapter (netlify/lib/connectors/readwise-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { readwiseAdapter } from "../../netlify/lib/connectors/readwise-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: readwiseAdapter });
