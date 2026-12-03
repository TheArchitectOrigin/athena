// Google Keep: no account. A Google Takeout zip is read on the device (./importer.ts): each note's JSON as a note,
// lists as to-do lists and labels as tags.
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "google-keep",
  label: "Google Keep",
  tagline: "Notes, lists and labels, from Google Takeout",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "google_keep",
    accepts: { ext: ["zip"], mime: ["application/zip"] },
    card: { name: "Google Keep", tagline: "Notes, lists and labels, from Google Takeout", aliases: "notes keep lists labels google takeout second brain", unit: ["note", "notes"], order: 120, home: "docs" },
  },
  help: "No sign-in. Ask Google Takeout for your Keep notes and import the zip it sends.",
});
