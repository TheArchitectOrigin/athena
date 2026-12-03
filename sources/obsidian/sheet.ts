// Obsidian's import sheet: how to bring a vault and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseObsidian } from "./importer";

const spec: NotesSpec = {
  name: "Obsidian",
  title: "Import your Obsidian vault",
  accept: ".zip,.md,application/zip,text/markdown",
  notes: /\.md$/i,
  folder: true,
  file: "Your vault's folder, or a zip of it",
  lede: "Athena brings every note in your vault, in the same folders, with its tags, and keeps the [[links]] between notes.",
  steps: [
    { title: "Find your vault", sub: "In Obsidian, open the vault switcher and choose Show in system explorer (Reveal in Finder on a Mac) to see its folder." },
    { title: "Choose the folder, or zip it first", sub: "On a computer, choose the folder itself. On a phone, or to send it elsewhere, compress it to a zip." },
    { title: "Add it here", sub: "Run it again later with your vault as it is then: only new notes are added." },
  ],
  privacy: "Athena reads your vault on this device and sends only the notes. They're encrypted on your server.",
  wrong: "There are no Obsidian notes in that. Choose your vault's folder, or a zip of it.",
  empty: "There are no notes in that vault.",
  parse: (files) => parseObsidian(files),
};

export default (changed?: () => void): void => openNotesImport("obsidian", spec, changed);
