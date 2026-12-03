// Bear's import sheet: how to get the export and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseBear } from "./importer";

const spec: NotesSpec = {
  name: "Bear",
  title: "Import from Bear",
  accept: ".zip,.md,.markdown,.txt,.bear2bk,application/zip,text/markdown,text/plain",
  notes: /\.(md|markdown|txt)$/i,
  folder: true,
  file: "The exported notes, their folder, or a zip",
  lede: "Your notes come over with their #tags and the [[links]] between them.",
  steps: [
    { title: "Select your notes", sub: "In Bear, choose Notes in the sidebar, select them all (⌘A), then choose File, then Export Notes." },
    { title: "Choose TextBundle", sub: "It keeps each note's pictures beside it, so they can come over too. Markdown brings the text alone." },
    { title: "Add them here", sub: "Choose the folder, the files or a zip of them. Run it again later: only new notes are added." },
  ],
  privacy: "Athena reads your notes on this device and sends only the notes, and their pictures if you choose. They're encrypted on your server.",
  wrong: "There are no Bear notes in that. Export from Bear as Markdown or TextBundle and choose what it saved.",
  empty: "There are no notes in that.",
  parse: (files) => parseBear(files),
};

export default (changed?: () => void): void => openNotesImport("bear", spec, changed);
