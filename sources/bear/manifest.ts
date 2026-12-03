// Bear: no account. Its Markdown or TextBundle export is read on the device (./importer.ts): Bear's tags as tags and
// [[links]] as links between the notes.
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "bear",
  label: "Bear",
  tagline: "Notes, tags and links, from a Markdown export",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "bear",
    accepts: { ext: ["zip", "md", "markdown", "txt", "bear2bk"], mime: ["application/zip", "text/markdown", "text/plain"] },
    card: { name: "Bear", tagline: "Notes, tags and links, from a Markdown export", aliases: "notes markdown textbundle tags second brain", unit: ["note", "notes"], order: 125, home: "docs" },
  },
  // Bear publishes no mark to use, so its card shows the notes icon rather than a drawn guess.
  app: { noMark: true },
  help: "No sign-in. Export your notes from Bear as Markdown or TextBundle and import them here.",
});
