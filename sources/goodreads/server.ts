// Goodreads's adapter (netlify/lib/connectors/feeds-goodreads.ts) and its library export import
// (netlify/lib/connectors/goodreads-library.ts).
// Plays and Watch & read titles come from the same streams: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { goodreadsAdapter } from "../../netlify/lib/connectors/feeds-goodreads";
import { goodreadsRecent } from "../../netlify/lib/connectors/activity-recent";
import { importBooks, libraryTarget, rememberImportedBooks } from "../../netlify/lib/connectors/goodreads-library";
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
