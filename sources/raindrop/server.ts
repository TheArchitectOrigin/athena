// Raindrop.io's adapter (sources/raindrop/adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { raindropAdapter } from "./adapter";
import { raindropRecent } from "../../netlify/lib/connectors/activity-recent";
import { raindropBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: raindropAdapter, capabilities: { plays: { recent: raindropRecent, backfill: raindropBackfill } } });
