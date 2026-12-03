// Evernote: no account. Its .enex export, one file per notebook, is read on the device (./importer.ts): each note's
// HTML as Markdown, its tags, and its notebook as a folder.
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "evernote",
  label: "Evernote",
  tagline: "Notebooks, notes and tags, from .enex files",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "evernote",
    accepts: { ext: ["enex", "zip"], mime: ["application/enex+xml", "application/xml", "application/zip"] },
    card: { name: "Evernote", tagline: "Notebooks, notes and tags, from .enex files", aliases: "notes notebooks enex second brain", unit: ["note", "notes"], order: 115, home: "docs" },
  },
  help: "No sign-in. Export each notebook from Evernote as an .enex file and import them here.",
});
