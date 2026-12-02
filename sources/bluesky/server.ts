// Bluesky's adapter (sources/bluesky/adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { blueskyAdapter } from "./adapter";
import { blueskyRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: blueskyAdapter, capabilities: { plays: { recent: blueskyRecent } } });
