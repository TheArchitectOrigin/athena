// Bearable's import: habits as Day entries, a mood on days with none, symptoms and energy sealed with health
// (netlify/lib/days/importer.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { bearableImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: bearableImporter };

export default defineServer(manifest, { importer, capabilities: { habits: { importer } } });
