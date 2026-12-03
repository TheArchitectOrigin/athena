// Google Keep's import sheet: how to get the export and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseGoogleKeep } from "./importer";

const spec: NotesSpec = {
  name: "Google Keep",
  title: "Import from Google Keep",
  accept: ".zip,application/zip",
  notes: /(^|\/)Keep\/[^/]+\.json$|^[^/]+\.json$/i,
  file: "The zip from Google Takeout",
  lede: "Your notes and lists come over with their labels as tags. Notes you archived in Keep go to Archived.",
  steps: [
    { title: "Open Google Takeout", sub: "Go to takeout.google.com, choose Deselect all, then tick Keep." },
    { title: "Make the export", sub: "Choose Next step, then Create export. Google emails you when the zip is ready." },
    { title: "Add the zip here", sub: "Notes in Keep's trash are left out. Run it again later with a newer export: only new notes are added." },
  ],
  privacy: "Athena reads the zip on this device and sends only your notes, and their pictures if you choose. They're encrypted on your server.",
  wrong: "There are no Keep notes in that zip. In Google Takeout, tick Keep and choose the zip it sends.",
  empty: "There are no notes in that export.",
  parse: (files) => parseGoogleKeep(files),
};

export default (changed?: () => void): void => openNotesImport("google_keep", spec, changed);
