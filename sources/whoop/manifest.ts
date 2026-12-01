// Whoop: the owner's sleep and recovery, signed in with the owner's own Whoop app (netlify/lib/connectors/whoop-direct.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import { WHOOP_API_URL, WHOOP_SCOPE, SEALED } from "../../lib/presets/health";

export default defineSource({
  id: "whoop",
  label: "Whoop",
  tagline: "Your sleep and recovery",
  icon: "heart",
  category: "health",
  order: 630,
  regions: "*",
  hosts: ["api.prod.whoop.com"],
  url: WHOOP_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: { health: {} },
  scope: WHOOP_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Whoop",
  clientIdHint: "Client ID",
  readTools: ["sleep", "workouts", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep and workouts",
  help: `Make a Whoop app once at developer-dashboard.whoop.com. Athena reads your sleep and workouts, with each night's recovery. ${SEALED}`,
});
