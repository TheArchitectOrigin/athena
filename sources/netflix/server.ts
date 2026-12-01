// Netflix: an account with nothing to call (netlify/lib/connectors/netflix-history.ts), and its viewing activity
// import, folded with Trakt's entries for the same episode or film.
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { importViewing, netflixAdapter, viewingTarget } from "../../netlify/lib/connectors/netflix-history";
import type { NetflixDay } from "../../lib/netflix-csv";
import { netflixImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<NetflixDay> = {
  importer: netflixImporter,
  target: (account) => viewingTarget(account!),
  write: (days, ctx) => importViewing(ctx.target, days),
};

export default defineServer(manifest, { adapter: netflixAdapter, importer, capabilities: { plays: { importer }, library: { importer } } });
