// Spotify's adapter (./adapter.ts) and its streaming history import (./history.ts).
// Its plays: the hourly check, the history load and the import (lib/capabilities/plays.server.ts). Artists' genres for
// Music (./genres.ts).
import { defineServer } from "../../netlify/lib/sources";
import { spotifyAdapter } from "./adapter";
import { spotifyRecent } from "./recent";
import { spotifyBackfill } from "./backfill";
import { spotifyHistoryImport } from "./history";
import { spotifyGenreLookup } from "./genres";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: spotifyAdapter, importer: spotifyHistoryImport, genres: spotifyGenreLookup, capabilities: { plays: { recent: spotifyRecent, backfill: spotifyBackfill, importer: spotifyHistoryImport } } });
