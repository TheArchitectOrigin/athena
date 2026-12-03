// Day One: no account. Its JSON export is read on the device (./importer.ts): each entry a note dated when it was
// written, so it shows on that day in Days, in a folder named after its journal.
import { defineFileSource } from "#lib/sources/types";

export default defineFileSource({
  id: "day-one",
  label: "Day One",
  tagline: "Journal entries, on the days you wrote them",
  icon: "note",
  category: "docs",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["notes"] }],
  capabilities: { notes: {} },
  importer: {
    format: "day_one",
    accepts: { ext: ["zip", "json"], mime: ["application/zip", "application/json"] },
    card: { name: "Day One", tagline: "Journal entries, on the days you wrote them", aliases: "journal diary entries notes days", unit: ["entry", "entries"], order: 130, home: "docs" },
  },
  help: "No sign-in. Export your journals from Day One as JSON and import the zip here.",
});
