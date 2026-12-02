// Steam's adapter (netlify/lib/connectors/steam-direct.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { steamAdapter } from "../../netlify/lib/connectors/steam-direct";
import { steamRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: steamAdapter, capabilities: { plays: { recent: steamRecent } } });
