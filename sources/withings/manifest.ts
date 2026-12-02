// Withings: the owner's weight, activity and sleep, signed in with the owner's own Withings app (./adapter.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";
import { SEALED } from "../_shared/copy";

export const WITHINGS_API_URL = "https://wbsapi.withings.net";
/** Measures (weight, body), activity, sleep. Comma-separated, as Withings wants. */
export const WITHINGS_SCOPE = "user.metrics,user.activity,user.sleepevents";

export default defineSource({
  id: "withings",
  label: "Withings",
  tagline: "Weight, activity and sleep",
  icon: "heart",
  category: "health",
  order: 620,
  regions: "*",
  hosts: ["wbsapi.withings.net"],
  url: WITHINGS_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: { metrics: { sleep: 40, steps: 40, weight: 10 } } satisfies HealthCapability,
  },
  scope: WITHINGS_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Withings",
  clientIdHint: "Client ID",
  readTools: ["body_measures", "daily_activity", "daily_sleep", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your sleep, weight and steps",
  help: `Make a Withings app once at developer.withings.com/dashboard. Athena reads your weight and body measures, daily activity and sleep. ${SEALED}`,
  app: { clientGuide: { minutes: 3, steps: [{ title: "Make a Withings app", sub: "Choose Create an application, then Public API. Name it Athena and paste this as the callback URL.", open: "https://developer.withings.com/dashboard/", copy: "redirect" }, { title: "Paste the Client ID and Secret", fields: "both" }] }, noMark: true },
});
