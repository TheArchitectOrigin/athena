// Swarm: the owner's Foursquare check-ins, through its own API (netlify/lib/connectors/swarm-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { SWARM_API_URL } from "../../lib/presets/travel";

export default defineSource({
  id: "swarm",
  label: "Swarm",
  tagline: "Your check-ins",
  icon: "pin",
  category: "travel",
  order: 750,
  regions: "*",
  hosts: ["api.foursquare.com", "foursquare.com"],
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
});
