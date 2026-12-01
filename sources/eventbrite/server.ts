// Eventbrite's adapter (netlify/lib/connectors/eventbrite-direct.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { eventbriteAdapter } from "../../netlify/lib/connectors/eventbrite-direct";
import { eventbriteRecent } from "../../netlify/lib/connectors/activity-recent";
import { eventbriteBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: eventbriteAdapter, capabilities: { plays: { recent: eventbriteRecent, backfill: eventbriteBackfill } } });
