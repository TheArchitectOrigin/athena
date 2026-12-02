// Google Maps: journey times for Leave by, with the owner's Routes API key (./api.ts).
import { defineSource } from "../../lib/sources/types";
import type { RouteCapability } from "../../lib/capabilities/transit";

export default defineSource({
  id: "google-routes",
  label: "Google Maps",
  tagline: "Journey times for Leave by",
  icon: "car",
  category: "travel",
  order: 770,
  regions: "*",
  hosts: ["routes.googleapis.com"],
  keyEnv: "ATHENA_GOOGLE_ROUTES_KEY",
  aliases: ["google maps", "routes", "directions", "routes api", "leave by", "journey time", "travel time"],
  url: "https://routes.googleapis.com",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["transit.route"] }],
  capabilities: { "transit.route": { name: "Google Maps", modes: ["transit", "walk", "cycle", "drive"], trafficAware: true, billed: true } satisfies RouteCapability },
  scope: "",
  readTools: [],
  recipes: [],
  setup: {
    minutes: 6,
    steps: [
      { title: "Make a project in Google Cloud", sub: "Any name. Google asks for a billing account, but Routes has a monthly free allowance, and Athena asks once for each upcoming event, or twice for a drive.", open: "https://console.cloud.google.com/projectcreate" },
      { title: "Turn on the Routes API", sub: "In that project, under APIs and services.", open: "https://console.cloud.google.com/apis/library/routes.googleapis.com" },
      { title: "Make an API key", sub: "Under Credentials. Then edit it and restrict it to the Routes API, so it can't be used for anything else.", open: "https://console.cloud.google.com/apis/credentials" },
    ],
    paste: { title: "Paste the key here", sub: "Athena checks it with one short walking route." },
  },
  help: "Outside London, Leave by asks Google how long the trip takes by public transport, on foot, by bike or by car. Athena sends two map coordinates and the time you need to arrive. It never sends a name, an address or what the event is.",
  live: {
    meta: "Journey times for Leave by",
    foot: "Athena sends Google two coordinates and an arrival time, never a name or an address.",
    added: { title: "Leave by uses it now", sentence: "Outside London, Leave by times come from Google instead of an estimate from the distance." },
  },
});
