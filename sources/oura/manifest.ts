// Oura: the owner's sleep and readiness, signed in with the owner's own Oura app (netlify/lib/connectors/oura-direct.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import { OURA_API_URL, OURA_SCOPE, SEALED } from "../../lib/presets/health";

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
  capabilities: { health: {} },
  scope: OURA_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Oura",
  clientIdHint: "Client ID",
  readTools: ["daily_sleep", "daily_readiness", "daily_activity", "workouts", "sessions", "tags", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep and workouts",
  help: `Make an Oura app once at cloud.ouraring.com/oauth/applications. Athena reads your sleep, readiness, activity and workouts, your meditation and breathing sessions, and your coffee and alcohol tags, while your Oura Membership is active. ${SEALED}`,
});
