// Evernote's import sheet: how to get the export and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseEvernote } from "./importer";

const spec: NotesSpec = {
  name: "Evernote",
  title: "Import from Evernote",
  accept: ".enex,.zip,application/enex+xml,application/xml,application/zip",
  notes: /\.enex$/i,
  file: "Your .enex files, or a zip of them",
  lede: "Each notebook comes over as a folder of notes, with their tags and checklists.",
  steps: [
    { title: "Export a notebook", sub: "In Evernote on a computer, right-click a notebook in the sidebar, choose Export notebook, and pick ENEX as the format." },
    { title: "Do it for each notebook", sub: "Each notebook is its own .enex file, named after it, and its notes go in a folder of that name in Athena." },
    { title: "Add them here", sub: "Choose the files, or a zip of them. Run it again later: only new notes are added." },
  ],
  privacy: "Athena reads the files on this device and sends only the notes, and their pictures if you choose. They're encrypted on your server.",
  wrong: "There are no Evernote notes in that. Export a notebook as ENEX and choose the .enex file.",
  empty: "There are no notes in that export.",
  parse: (files) => parseEvernote(files),
};

export default (changed?: () => void): void => openNotesImport("evernote", spec, changed);
