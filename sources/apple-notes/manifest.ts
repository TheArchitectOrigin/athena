// Apple Notes: no account. Notes exported as Markdown on a Mac, or the text files in a copy of your iCloud data, are
// read on the device (./importer.ts).
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "apple-notes",
  label: "Apple Notes",
  tagline: "Notes, folders and tags, from an export",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "apple_notes",
    accepts: { ext: ["zip", "md", "txt"], mime: ["application/zip", "text/markdown", "text/plain"] },
    card: { name: "Apple Notes", tagline: "Notes, folders and tags, from an export", aliases: "notes icloud iphone mac markdown text second brain", unit: ["note", "notes"], order: 105, home: "docs" },
  },
  help: "No sign-in. Export your notes as Markdown from Notes on a Mac, or ask Apple for a copy of your iCloud data, and import the files here.",
});
