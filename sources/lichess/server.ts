// Lichess's adapter, read-only over its public API (netlify/lib/connectors/lichess-direct.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lichessAdapter } from "../../netlify/lib/connectors/lichess-direct";
import { lichessRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lichessAdapter, capabilities: { plays: { recent: lichessRecent } } });
