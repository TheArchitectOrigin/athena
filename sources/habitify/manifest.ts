// Habitify: each day's habits, with the owner's API key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { HABITIFY_API_URL } from "../../lib/presets/life";

export default defineSource({
  id: "habitify",
  label: "Habitify",
  tagline: "The habits you tick off each day",
  icon: "checklist",
  category: "habits",
  order: 820,
  regions: "*",
  hosts: ["api.habitify.me"],
  lifeLog: { rule: "Habits (Habitify)" },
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
