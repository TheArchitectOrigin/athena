// Trakt's adapter (netlify/lib/connectors/trakt-direct.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { traktAdapter } from "../../netlify/lib/connectors/trakt-direct";
import { traktRecent } from "../../netlify/lib/connectors/media-recent";
import { traktBackfill } from "../../netlify/lib/connectors/trakt-backfill";
import manifest from "./manifest";

const streams = { recent: traktRecent, backfill: traktBackfill };

export default defineServer(manifest, { adapter: traktAdapter, capabilities: { plays: streams, library: streams } });
