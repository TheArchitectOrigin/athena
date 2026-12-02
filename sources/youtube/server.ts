// YouTube's adapter (sources/youtube/adapter.ts) and its Takeout watch history import
// (netlify/lib/connectors/youtube-history.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { youtubeAdapter } from "./adapter";
import { youtubeRecent } from "../../netlify/lib/connectors/media-recent";
import { youtubeBackfill } from "./backfill";
import { historyTarget, importDays } from "../../netlify/lib/connectors/youtube-history";
import type { TakeoutDay } from "../../lib/youtube-takeout";
import { youtubeImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<TakeoutDay> = {
  importer: youtubeImporter,
  target: (account) => historyTarget(account!),
  write: (days, ctx, body) => importDays(ctx.target, days, { metrics: body.metrics !== false }),
};
const streams = { recent: youtubeRecent, backfill: youtubeBackfill, importer };

export default defineServer(manifest, { adapter: youtubeAdapter, importer, capabilities: { plays: streams, library: streams } });
