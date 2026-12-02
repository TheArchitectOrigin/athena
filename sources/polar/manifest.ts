// Polar: the owner's training and sleep, signed in with the owner's own Polar app (./adapter.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";
import { POLAR_API_URL, POLAR_SCOPE, SEALED } from "../../lib/presets/health";

export default defineSource({
  id: "polar",
  label: "Polar",
  tagline: "Your training and sleep",
  icon: "heart",
  category: "health",
  order: 640,
  regions: "*",
  hosts: ["www.polaraccesslink.com", "polarremote.com"],
  lifeLog: { rule: "Whoop and Polar" },
  url: POLAR_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: { metrics: { sleep: 30, steps: 30, workouts: 40 }, notes: { sleep: { chosen: "Polar doesn't share resting heart rate, so the next app fills it in." } } } satisfies HealthCapability,
  },
  scope: POLAR_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Polar",
  clientIdHint: "Client ID",
  readTools: ["exercises", "daily_activity", "sleep", "day_summary", "changed_days"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep and workouts",
  help: `Make a Polar app once at admin.polaraccesslink.com. Athena reads your workouts and sleep, and counts your steps. ${SEALED}`,
});
