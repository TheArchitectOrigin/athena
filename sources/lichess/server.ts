// Lichess's adapter, read-only over its public API (sources/lichess/adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lichessAdapter } from "./adapter";
import { lichessRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lichessAdapter, capabilities: { plays: { recent: lichessRecent } } });
