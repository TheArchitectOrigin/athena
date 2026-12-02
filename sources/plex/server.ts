// Plex's adapter (netlify/lib/connectors/plex-direct.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { plexAdapter } from "../../netlify/lib/connectors/plex-direct";
import { plexRecent } from "../../netlify/lib/connectors/media-recent";
import { plexBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

const streams = { recent: plexRecent, backfill: plexBackfill };

export default defineServer(manifest, { adapter: plexAdapter, capabilities: { plays: streams, library: streams } });
