// Lichess's adapter, read-only over its public API (netlify/lib/connectors/lichess-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lichessAdapter } from "../../netlify/lib/connectors/lichess-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lichessAdapter });
