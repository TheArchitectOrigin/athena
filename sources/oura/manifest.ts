// Oura: the owner's sleep and readiness, signed in with the owner's own Oura app (./adapter.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";
import { SEALED } from "../_shared/copy";

export const OURA_API_URL = "https://api.ouraring.com/v2";
/** Daily sleep, readiness and activity, workouts, sessions (meditation, breathing) and tags. Not heart rate series or personal details. */
export const OURA_SCOPE = "daily workout session tag";

export default defineSource({
  id: "oura",
  label: "Oura",
  tagline: "Your sleep and readiness",
  icon: "bed",
  category: "health",
  order: 610,
  regions: "*",
  hosts: ["api.ouraring.com"],
  url: OURA_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: {
      metrics: { sleep: 10, steps: 20, workouts: 50, nutrition: 20, mind: 20 },
      // Coffee and alcohol from its tags; mindful minutes from its meditation and breathing sessions.
      notes: { nutrition: { chosen: "Oura counts coffee and alcohol from your tags. Calories and water still come from Apple Health." } },
    } satisfies HealthCapability,
  },
  scope: OURA_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Oura",
  clientIdHint: "Client ID",
  readTools: ["daily_sleep", "daily_readiness", "daily_activity", "workouts", "sessions", "tags", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep and workouts",
  help: `Make an Oura app once at cloud.ouraring.com/oauth/applications. Athena reads your sleep, readiness, activity and workouts, your meditation and breathing sessions, and your coffee and alcohol tags, while your Oura Membership is active. ${SEALED}`,
  app: { clientGuide: { minutes: 2, steps: [{ title: "Make an Oura app", sub: "Choose New application, name it Athena and paste this under Redirect URIs.", open: "https://cloud.ouraring.com/oauth/applications", copy: "redirect" }, { title: "Paste the Client ID and Client Secret", fields: "both" }], heads_up: "Oura only shares your data while your Oura Membership is active." }, alsoIn: ["food", "habits"] },
});
