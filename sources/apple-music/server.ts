// Apple Music's import: the default write, leaving out songs Last.fm has that day (the manifest's yieldsTo).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { appleMusicImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: appleMusicImporter };

export default defineServer(manifest, { importer, capabilities: { plays: { importer } } });
