// Spotify's adapter (sources/spotify/adapter.ts) and its streaming history import (./history.ts).
// Its plays: the hourly check, the history load and the import (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { spotifyAdapter } from "./adapter";
import { spotifyRecent } from "../../netlify/lib/connectors/media-recent";
import { spotifyBackfill } from "../../netlify/lib/connectors/backfill-tools";
import { spotifyHistoryImport } from "./history";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: spotifyAdapter, importer: spotifyHistoryImport, capabilities: { plays: { recent: spotifyRecent, backfill: spotifyBackfill, importer: spotifyHistoryImport } } });
