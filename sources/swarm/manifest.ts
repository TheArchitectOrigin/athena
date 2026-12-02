// Swarm: the owner's Foursquare check-ins, through its own API (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const SWARM_API_URL = "https://api.foursquare.com/v2";
/** Foursquare's v2 API wants a version date on every call. */
export const SWARM_API_VERSION = "20240601";

export default defineSource({
  id: "swarm",
  label: "Swarm",
  tagline: "Your check-ins",
  icon: "pin",
  category: "travel",
  order: 750,
  regions: "*",
  hosts: ["api.foursquare.com", "foursquare.com"],
  sealed: true,
  url: SWARM_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["places"] }],
  capabilities: { places: { kinds: ["checkin"] } },
  panels: ["timeline"],
  scope: "",
  needsOwnClient: true,
  ownClientLabel: "Foursquare",
  clientIdHint: "Client ID",
  readTools: ["checkins"],
  recipes: ["life-log", "custom"],
  help: "Make a Foursquare app once at foursquare.com/developers and add Athena's callback address to it. Athena reads your check-ins each night and never checks in. Where you've been is encrypted and only shown to you.",
  app: { clientGuide: { minutes: 3, steps: [{ title: "Make a Foursquare project", sub: "Sign in with the account you use for Swarm, choose Create a new project and name it Athena.", open: "https://foursquare.com/developers/home" }, { title: "Add Athena's address", sub: "In the project's settings, paste this under Redirect URL and save.", copy: "redirect" }, { title: "Paste the Client ID and Client Secret", sub: "They're on the same settings page.", fields: "both" }] } },
});
