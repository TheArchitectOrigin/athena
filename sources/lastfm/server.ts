// Last.fm's adapter (./adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lastfmAdapter } from "./adapter";
import { lastfmRecent } from "./recent";
import { lastfmBackfill } from "./backfill";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lastfmAdapter, capabilities: { plays: { recent: lastfmRecent, backfill: lastfmBackfill } } });
