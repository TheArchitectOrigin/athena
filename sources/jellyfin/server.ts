// Jellyfin's adapter (netlify/lib/connectors/jellyfin-direct.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { jellyfinAdapter } from "../../netlify/lib/connectors/jellyfin-direct";
import { jellyfinRecent } from "../../netlify/lib/connectors/media-recent";
import { jellyfinBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

const streams = { recent: jellyfinRecent, backfill: jellyfinBackfill };

export default defineServer(manifest, { adapter: jellyfinAdapter, capabilities: { plays: streams, library: streams } });
