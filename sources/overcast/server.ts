// Overcast's import: the default write, episodes as listened entries (netlify/lib/days/importer.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { overcastImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: overcastImporter };

export default defineServer(manifest, { importer, capabilities: { plays: { importer } } });
