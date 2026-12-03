// Obsidian: no account. A vault, as a zip or a folder, is read on the device (./importer.ts): each Markdown file a
// note, its folders as folders, and [[wikilinks]] as links between the notes.
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "obsidian",
  label: "Obsidian",
  tagline: "Your vault's notes, folders, tags and links",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "obsidian",
    accepts: { ext: ["zip", "md"], mime: ["application/zip", "text/markdown"] },
    card: { name: "Obsidian", tagline: "Your vault's notes, folders, tags and links", aliases: "notes vault markdown wikilinks second brain zettelkasten", unit: ["note", "notes"], order: 100, home: "docs" },
  },
  help: "No sign-in. Choose your vault's folder, or a zip of it, and Athena reads its notes on this device.",
});
