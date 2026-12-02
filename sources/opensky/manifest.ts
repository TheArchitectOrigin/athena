// OpenSky: live flight times with no key (./api.ts).
import { defineSource } from "../../lib/sources/types";
import type { FlightsCapability } from "../../lib/capabilities/flights";

export const OPENSKY_API_URL = "https://opensky-network.org/api";

export default defineSource({
  id: "opensky",
  label: "OpenSky",
  tagline: "Live flight times, no key needed",
  icon: "plane",
  category: "travel",
  order: 760,
  regions: "*",
  hosts: ["opensky-network.org"],
  aliases: ["flight status", "flights", "live flights", "flight tracker", "plane", "departures", "arrivals", "airport", "ads-b", "opensky network"],
  url: OPENSKY_API_URL,
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "direct", provides: ["flights"] }],
  capabilities: { flights: { has: { gates: false, schedule: false, terminal: false } } satisfies FlightsCapability },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Flights already use OpenSky, so there's nothing to set up. It sees a plane once it's moving: still on the ground after its time, departed or landed. It has no gates; the terminal comes from your booking.",
  live: {
    meta: "Live flight times",
    foot: "Athena sends OpenSky only the area around an airport, never anything about you or your booking.",
    added: { title: "Flights use it now", sentence: "Your flights show departed and landed on Home and the day page." },
  },
  app: { noMark: true },
});
