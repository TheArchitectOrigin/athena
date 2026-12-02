// Whoop: the owner's sleep and recovery, signed in with the owner's own Whoop app (./adapter.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";
import { SEALED } from "../_shared/copy";

export const WHOOP_API_URL = "https://api.prod.whoop.com/developer/v2";
/** Sleep, workouts, recovery and cycles; `offline` for a refresh token. Not profile or body measurements. */
export const WHOOP_SCOPE = "read:sleep read:workout read:recovery read:cycles offline";

export default defineSource({
  id: "whoop",
  label: "Whoop",
  tagline: "Your sleep and recovery",
  icon: "heart",
  category: "health",
  order: 630,
  regions: "*",
  hosts: ["api.prod.whoop.com"],
  lifeLog: { step: { order: 180, text: "Whoop and Polar: call day_summary with date for each day and pass its object straight to athena_health_day. Also re-read the last 3 days every run, and for Polar add the dates changed_days returns, so a watch that synced late is still saved." }, rule: "Whoop and Polar" },
  url: WHOOP_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: { metrics: { sleep: 20, workouts: 30 }, nightScore: "recovery" } satisfies HealthCapability,
  },
  scope: WHOOP_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Whoop",
  clientIdHint: "Client ID",
  readTools: ["sleep", "workouts", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep and workouts",
  help: `Make a Whoop app once at developer-dashboard.whoop.com. Athena reads your sleep and workouts, with each night's recovery. ${SEALED}`,
  app: { clientGuide: { minutes: 3, steps: [{ title: "Make a Whoop app", sub: "Make a team (any name), then Create App and name it Athena. Under Scopes, tick sleep, workout, recovery and cycles. Paste this under Redirect URIs.", open: "https://developer-dashboard.whoop.com/", copy: "redirect" }, { title: "Paste the Client ID and Client Secret", sub: "Both show once the app is made.", fields: "both" }] } },
});
