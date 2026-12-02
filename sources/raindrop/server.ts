// Raindrop.io's adapter (./adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { raindropAdapter } from "./adapter";
import { raindropRecent } from "./recent";
import { raindropBackfill } from "./backfill";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: raindropAdapter, capabilities: { plays: { recent: raindropRecent, backfill: raindropBackfill } } });
