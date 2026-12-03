// Day One's import sheet: how to get the export and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseDayOne } from "./importer";

const spec: NotesSpec = {
  name: "Day One",
  title: "Import your Day One journal",
  accept: ".zip,.json,application/zip,application/json",
  notes: /\.json$/i,
  file: "The zip Day One saves",
  lede: "Each entry becomes a note dated to the day you wrote it, so it shows in Days.",
  steps: [
    { title: "Export as JSON", sub: "In Day One, choose Export (in Settings on a phone, or the File menu on a Mac) and pick JSON." },
    { title: "Choose the journals", sub: "Pick the journals you want, and include media to bring each entry's photos and PDFs too." },
    { title: "Add the zip here", sub: "Each journal becomes a folder in Notes. Run it again later: only new entries are added." },
  ],
  privacy: "Athena reads your journal on this device and sends only the entries, and their photos if you choose. They're encrypted on your server.",
  wrong: "That isn't a Day One export. In Day One, export as JSON and choose the zip it saves.",
  empty: "There are no entries in that export.",
  parse: (files) => parseDayOne(files),
};

export default (changed?: () => void): void => openNotesImport("day_one", spec, changed);
