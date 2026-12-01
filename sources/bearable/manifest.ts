// Bearable: no account. Its CSV export is read on the device (sources/bearable/importer.ts): factors as habits, moods, and symptoms and energy sealed with health.
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "bearable",
  label: "Bearable",
  tagline: "Mood, symptoms and factors, from a file",
  icon: "heart",
  category: "habits",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["habits", "mood"] }],
  capabilities: { habits: { skips: false }, mood: {} },
  importer: {
    format: "bearable",
    accepts: { ext: ["csv"], mime: ["text/csv"] },
    card: { name: "Bearable", tagline: "Mood, symptoms and factors, from a file", aliases: "mood energy symptoms health habits factors", unit: ["day", "days"], order: 20 },
  },
  help: "No sign-in. In Bearable, open Settings, export your data as CSV and import it here.",
});
