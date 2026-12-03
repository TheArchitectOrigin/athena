// Apple Notes' import: notes, in their folders, then the links between them (netlify/lib/notes-import.ts).
import { defineServer } from "#netlify/lib/sources";
import { notesImportServer } from "#netlify/lib/notes-import";
import { sniffAppleNotes } from "./importer";
import manifest from "./manifest";

export default defineServer(manifest, { importer: notesImportServer(manifest.id, sniffAppleNotes) });
