// Trakt's adapter (netlify/lib/connectors/trakt-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { traktAdapter } from "../../netlify/lib/connectors/trakt-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: traktAdapter });
