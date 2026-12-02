// Daylio: no account. Its CSV export is read on the device (sources/daylio/importer.ts): activities as habits, moods and notes.
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "daylio",
  label: "Daylio",
  tagline: "Moods, activities and notes, from a file",
  icon: "heart",
  category: "habits",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["habits", "mood"] }],
  capabilities: { habits: { skips: false }, mood: {} },
  importer: {
    format: "daylio",
    accepts: { ext: ["csv"], mime: ["text/csv"] },
    card: { name: "Daylio", tagline: "Moods, activities and notes, from a file", aliases: "mood diary journal activities habits", unit: ["entry", "entries"], order: 10 },
  },
  help: "No sign-in. In Daylio, open More, then Export entries, choose CSV and import the file here.",
});
