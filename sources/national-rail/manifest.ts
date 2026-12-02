// National Rail: live departures for booked trains, with the owner's key (./board.ts).
import { defineSource } from "../../lib/sources/types";
import type { DeparturesCapability } from "../../lib/capabilities/transit";

export default defineSource({
  id: "national-rail",
  label: "National Rail",
  tagline: "Live departures for your train bookings",
  icon: "train",
  category: "travel",
  order: 790,
  regions: ["GB"],
  hosts: ["api1.raildata.org.uk"],
  keyEnv: "ATHENA_RDM_KEY",
  aliases: ["trains", "rail", "departures", "live departure board", "darwin", "rail data marketplace", "platform", "delays"],
  url: "https://api1.raildata.org.uk",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["transit.departures"] }],
  capabilities: { "transit.departures": { name: "National Rail", stations: "CRS" } satisfies DeparturesCapability },
  scope: "",
  readTools: [],
  recipes: [],
  setup: {
    minutes: 4,
    steps: [
      { title: "Sign up at raildata.org.uk", sub: "The Rail Data Marketplace. It's free.", open: "https://raildata.org.uk/" },
      { title: "Subscribe to Live Departure Board", sub: "Search the catalogue for it. Then open the product's Specification tab and copy the consumer key." },
    ],
    paste: { title: "Paste the consumer key here", sub: "Athena checks it by reading one row of a departure board." },
  },
  help: "From 3 hours before a booked train leaves, Athena reads the departure board for it: on time, late, cancelled and the platform. It sends only the two station codes and a time window. It never sends a name or your booking.",
  live: {
    meta: "Live departures",
    foot: "Athena sends National Rail two station codes, never a name or your booking.",
    added: { title: "Your trains use it now", sentence: "Train bookings show live times and platforms from 3 hours before they leave." },
  },
});
