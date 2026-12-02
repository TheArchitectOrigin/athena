// Daylio's import: habits as Day entries, a mood on days with none, notes under "From Daylio" (netlify/lib/days/importer.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { DAYLIO_HEADING } from "../../lib/daylio-csv";
import { daylioImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: daylioImporter, journal: DAYLIO_HEADING };

export default defineServer(manifest, { importer, capabilities: { habits: { importer } } });
