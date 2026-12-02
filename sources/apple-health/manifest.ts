// Apple Health: no account. An iPhone Shortcut sends each day's figures to Athena (POST /api/health/day), set up in
// Settings → From your iPhone. Every figure an iPhone keeps, from the phone, a watch or any app that writes to Health.
// Its days are stored under its storage key, apple_health (lib/capabilities/health.ts healthSourcesOf).
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";

export default defineSource({
  id: "apple-health",
  label: "Apple Health",
  tagline: "Sleep, steps, weight, workouts, food and mind, from your iPhone",
  icon: "heart",
  category: "health",
  order: 10,
  regions: "*",
  hosts: [],
  account: false,
  sealed: true,
  url: "",
  auth: "none",
  connections: [{ id: "shortcut", auth: "none", via: "public", provides: ["health"] }],
  capabilities: {
    health: {
      metrics: { sleep: 50, steps: 10, weight: 20, workouts: 10, nutrition: 10, mind: 10 },
      notes: { nutrition: { chosen: "Calories, water, coffee and drinks, from any food app that writes to Apple Health." } },
    } satisfies HealthCapability,
  },
  scope: "",
  readTools: [],
  recipes: ["life-log"],
  aliases: ["iPhone", "Shortcut", "calories", "coffee", "caffeine", "water", "alcohol", "meditation", "mindful", "State of Mind"],
  app: {
    alsoIn: ["food", "habits"],
    setup: { href: "#/settings/iphone?tab=health", line: "Set up with a Shortcut" },
    via: ["MyFitnessPal", "Cronometer", "MacroFactor", "Lose It!", "Yazio", "Headspace", "Calm"],
  },
  help: "No sign-in. A Shortcut on your iPhone sends Athena yesterday's figures from Apple Health each morning. Set it up in Settings → From your iPhone.",
});
