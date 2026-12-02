// Last.fm's adapter (netlify/lib/connectors/lastfm-direct.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lastfmAdapter } from "../../netlify/lib/connectors/lastfm-direct";
import { lastfmRecent } from "../../netlify/lib/connectors/media-recent";
import { lastfmBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lastfmAdapter, capabilities: { plays: { recent: lastfmRecent, backfill: lastfmBackfill } } });
