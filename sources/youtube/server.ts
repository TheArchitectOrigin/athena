// YouTube's adapter (./adapter.ts) and its Takeout watch history import (./history.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "#netlify/lib/sources";
import { importProvenance, type ImportServer } from "#netlify/lib/days/importer";
import { youtubeAdapter } from "./adapter";
import { youtubeRecent } from "./recent";
import { youtubeBackfill } from "./backfill";
import { historyTarget } from "#netlify/lib/connectors/day-import";
import { importDays } from "./history";
import type { TakeoutDay } from "./takeout";
import { youtubeImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<TakeoutDay> = {
  importer: youtubeImporter,
  target: (account) => historyTarget(account!),
  write: (days, ctx, body) => importDays(ctx.target, days, { metrics: body.metrics !== false, provenance: importProvenance(ctx) }),
};
const streams = { recent: youtubeRecent, backfill: youtubeBackfill, importer };

export default defineServer(manifest, { adapter: youtubeAdapter, importer, capabilities: { plays: streams, library: streams } });
