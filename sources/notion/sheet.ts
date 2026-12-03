// Notion's export, as notes: how to get it and what Athena keeps. The sheet itself is
// app/src/components/notes-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openNotesImport, type NotesSpec } from "#app/components/notes-import";
import { parseNotion } from "./importer";

const spec: NotesSpec = {
  name: "Notion",
  title: "Import your Notion pages",
  accept: ".zip,.md,application/zip,text/markdown",
  notes: /\.md$/i,
  nested: /\.zip$/i,
  file: "The zip Notion sends you",
  lede: "Athena brings your pages as notes, with the pages they sit under as folders and the links between them. You don't need a Notion account.",
  steps: [
    { title: "Open Settings, then General", sub: "In Notion on a computer, open Settings, then General, and choose Export all workspace content. To export one page, use Export in its ••• menu." },
    { title: "Choose Markdown & CSV", sub: "Include subpages and create folders for subpages. Notion emails a link to the zip when it's ready." },
    { title: "Add the zip here", sub: "Run it again later with a newer export: only new pages are added." },
  ],
  privacy: "Athena reads the export on this device and sends only the pages, and their pictures if you choose. They're encrypted on your server.",
  wrong: "That isn't a Notion export. In Notion, export as Markdown & CSV and choose the zip it sends.",
  empty: "There are no pages in that export.",
  parse: (files) => parseNotion(files),
};

export default (changed?: () => void): void => openNotesImport("notion", spec, changed);
