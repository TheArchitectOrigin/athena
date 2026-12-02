// Eventbrite's adapter (./adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { eventbriteAdapter } from "./adapter";
import { eventbriteRecent } from "./recent";
import { eventbriteBackfill } from "./backfill";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: eventbriteAdapter, capabilities: { plays: { recent: eventbriteRecent, backfill: eventbriteBackfill } } });
