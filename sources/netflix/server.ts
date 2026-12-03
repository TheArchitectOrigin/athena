// Netflix: an account with nothing to call (./history.ts), and its viewing activity
// import, folded with Trakt's entries for the same episode or film.
import { defineServer } from "#netlify/lib/sources";
import { importProvenance, type ImportServer } from "#netlify/lib/days/importer";
import { importViewing, netflixAdapter, viewingTarget } from "./history";
import type { NetflixDay } from "./csv";
import { netflixImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<NetflixDay> = {
  importer: netflixImporter,
  target: (account) => viewingTarget(account!),
  write: (days, ctx) => importViewing(ctx.target, days, { provenance: importProvenance(ctx) }),
};

export default defineServer(manifest, { adapter: netflixAdapter, importer, capabilities: { plays: { importer }, library: { importer } } });
