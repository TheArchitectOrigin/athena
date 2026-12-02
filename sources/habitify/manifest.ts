// Habitify: each day's habits, with the owner's API key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const HABITIFY_API_URL = "https://api.habitify.me";

export default defineSource({
  id: "habitify",
  label: "Habitify",
  tagline: "The habits you tick off each day",
  icon: "checklist",
  category: "habits",
  order: 820,
  regions: "*",
  hosts: ["api.habitify.me"],
  lifeLog: { step: { order: 190, text: "Habits (Habitify): habits_on with date for each day. One habit entry per habit it lists, done or not: title = the habit's name, count = 1 when done is true and 0 when it isn't, note as given (\"skipped\", \"3 of 5 glasses\"; nothing for a plain miss), external_id = \"<habit_id>:<date>\", group \"habits\", source habitify. A bad habit's done means it was avoided: write it the same way." }, rule: "Habits (Habitify)" },
  url: HABITIFY_API_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["habits"] }],
  capabilities: { habits: { skips: true, whole: true } },
  scope: "",
  aliases: ["habit tracker", "streaks", "routines"],
  readTools: ["habits_on", "habit_logs"],
  recipes: ["life-log", "plays-watches", "custom"],
  setup: {
    minutes: 2,
    steps: [
      { title: "Open Habitify on your phone", sub: "Or the web app at app.habitify.me." },
      { title: "Go to Settings, then API key", sub: "Copy the key it shows." },
    ],
    paste: { title: "Paste the key here", sub: "Athena only reads your habits. It never ticks one off or changes a goal." },
  },
  activity: "your habits",
  help: "Athena reads each day's habits from Habitify: done, skipped or missed, and how far you got on a counted goal. They show as chips on each day.",
  app: { noMark: true },
});
