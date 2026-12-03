// Apple Notes' import sheet: the two ways Apple exports notes, and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseAppleNotes } from "./importer";

const spec: NotesSpec = {
  name: "Apple Notes",
  title: "Import from Apple Notes",
  accept: ".zip,.md,.txt,application/zip,text/markdown,text/plain",
  notes: /\.(md|markdown|txt)$/i,
  folder: true,
  file: "The exported notes, or the zip from Apple",
  lede: "Athena brings your notes with their folders and #tags, from either of the exports Apple makes.",
  steps: [
    { title: "On a Mac: export as Markdown", sub: "In Notes, select the notes you want, then choose File, then Export as, then Markdown. Do it once for each folder to keep your folders." },
    { title: "Or ask Apple for a copy", sub: "At Apple's Data and Privacy page, choose to get a copy of your data and tick iCloud Notes. Apple emails you when the zip is ready." },
    { title: "Add it here", sub: "Choose the folder or the files, or the zip from Apple. Locked notes aren't in either export." },
  ],
  privacy: "Athena reads your notes on this device and sends only the notes, and their pictures if you choose. They're encrypted on your server.",
  wrong: "There are no notes in that. Choose the Markdown files Notes exported, or the zip from Apple.",
  empty: "There are no notes in that.",
  parse: (files) => parseAppleNotes(files),
};

export default (changed?: () => void): void => openNotesImport("apple_notes", spec, changed);
