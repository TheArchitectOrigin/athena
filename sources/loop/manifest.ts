// Loop Habit Tracker (Android): no account. Its export is read on the device (sources/loop/importer.ts).
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "loop",
  label: "Loop",
  tagline: "Habits, from Loop's export",
  icon: "loop",
  category: "habits",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["habits"] }],
  capabilities: { habits: { skips: true } },
  importer: {
    format: "loop",
    accepts: { ext: ["zip", "csv"], mime: ["application/zip", "text/csv"] },
    card: { name: "Loop Habit Tracker", tagline: "Habits, from Loop's export", aliases: "habits streaks android checkmarks check-ins", unit: ["check-in", "check-ins"], order: 50 },
  },
  help: "No sign-in. In Loop, open Settings and choose Export as CSV, then import the zip here.",
});
