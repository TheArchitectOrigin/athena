// Goodreads's adapter (sources/goodreads/adapter.ts) and its library export import
// (sources/goodreads/library.ts).
// Plays and Watch & read titles come from the same streams: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { goodreadsAdapter } from "./adapter";
import { goodreadsRecent } from "../../netlify/lib/connectors/activity-recent";
import { importBooks, libraryTarget, rememberImportedBooks } from "./library";
import type { LibraryDay } from "../../lib/goodreads-csv";
import { goodreadsImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<LibraryDay> = {
  importer: goodreadsImporter,
  target: (account) => libraryTarget(account!),
  write: (days, ctx, body) => importBooks(ctx.target, days, { metrics: body.metrics !== false }),
  // The feed shows only recent books: what the file had is kept so the hourly check doesn't add them again.
  remember: (days, ctx) => rememberImportedBooks(ctx.account!.id, days),
};
const streams = { recent: goodreadsRecent, importer };

export default defineServer(manifest, { adapter: goodreadsAdapter, importer, capabilities: { plays: streams, library: streams } });
