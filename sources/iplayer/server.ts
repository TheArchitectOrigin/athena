// BBC iPlayer's import: the default write, programmes into Days and series and films into Watch & read.
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { iplayerImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer = { importer: iplayerImporter };

export default defineServer(manifest, { importer, capabilities: { plays: { importer }, library: { importer } } });
