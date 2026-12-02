// Loop's import: the default write, habits as Day entries (netlify/lib/days/importer.ts).
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { loopImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: loopImporter };

export default defineServer(manifest, { importer, capabilities: { habits: { importer } } });
