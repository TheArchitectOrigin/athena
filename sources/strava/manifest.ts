// Strava: the owner's runs and rides, signed in with the owner's own Strava app (./adapter.ts). Figures are sealed.
import { defineSource } from "../../lib/sources/types";
import type { HealthCapability } from "../../lib/capabilities/health";
import { SEALED } from "../_shared/copy";

export const STRAVA_API_URL = "https://www.strava.com/api/v3";
/** Your profile and every activity, private ones included. Comma-separated, as Strava wants. */
export const STRAVA_SCOPE = "read,activity:read_all";

export default defineSource({
  id: "strava",
  label: "Strava",
  tagline: "Your runs and rides",
  icon: "flag",
  category: "health",
  order: 600,
  regions: "*",
  hosts: ["www.strava.com"],
  url: STRAVA_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: { metrics: { workouts: 20 }, notes: { workouts: { alongside: "Strava adds its names, climbs and routes." } } } satisfies HealthCapability,
  },
  scope: STRAVA_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Strava",
  clientIdHint: "Client ID, a number",
  readTools: ["activities", "day_summary"],
  recipes: ["life-log", "plays-watches", "custom"],
  activity: "your workouts",
  help: `Make a Strava app once at strava.com/settings/api. You need a Strava subscription for that. Athena reads your activities, private ones too, and never posts. ${SEALED}`,
  app: { clientGuide: { minutes: 2, steps: [{ title: "Make a Strava app", sub: "Name it Athena. Category and website can be anything. Paste this under Authorization Callback Domain.", open: "https://www.strava.com/settings/api", copy: "host" }, { title: "Paste the Client ID and Client Secret", sub: "Both are on the same page once the app is made.", fields: "both" }], heads_up: "Strava only lets you make an app if you have a Strava subscription." }, terms: "By connecting, you accept Strava's API terms for personal use." },
});
