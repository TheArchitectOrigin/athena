// TfL: Tube line status and London journey times, with the owner's key (./api.ts).
import { defineSource } from "../../lib/sources/types";
import type { LinesCapability, RouteCapability } from "../../lib/capabilities/transit";

export default defineSource({
  id: "tfl",
  label: "TfL live",
  tagline: "Tube lines and London journey times",
  icon: "train",
  category: "travel",
  order: 780,
  regions: ["GB"],
  hosts: ["api.tfl.gov.uk"],
  keyEnv: "ATHENA_TFL_KEY",
  lifeLog: { commute: true },
  aliases: ["transport for london", "tube", "underground", "line status", "elizabeth line", "overground", "dlr", "journey planner", "leave by"],
  url: "https://api.tfl.gov.uk",
  auth: "token",
  connections: [
    { id: "key", auth: "token", via: "direct", provides: ["transit.route", "transit.lines"] },
    // Journey history (Oyster and contactless) from a file: no key (sources/tfl/importer.ts).
    { id: "file", auth: "none", via: "import", provides: [] },
  ],
  capabilities: {
    // The planner covers Greater London (./api.ts inLondon).
    "transit.route": { name: "TfL's Journey Planner", modes: ["transit", "walk", "cycle"] } satisfies RouteCapability,
    "transit.lines": { name: "TfL", modes: ["tube", "elizabeth-line", "overground", "dlr"] } satisfies LinesCapability,
  },
  scope: "",
  readTools: [],
  recipes: [],
  setup: {
    minutes: 3,
    steps: [
      { title: "Sign up at api-portal.tfl.gov.uk", sub: "It's free.", open: "https://api-portal.tfl.gov.uk/signup" },
      { title: "Subscribe to the 500 Requests per min product", sub: "Under Products. Then copy the primary key from your profile." },
    ],
    paste: { title: "Paste the key here", sub: "Athena checks it by reading one line's status." },
  },
  entryName: "TfL",
  importer: {
    format: "tfl",
    accepts: { ext: ["csv"], mime: ["text/csv"] },
    card: { name: "TfL journeys", tagline: "Oyster and contactless history, from a file", aliases: "transport for london oyster contactless tube underground overground bus train journeys commute", unit: ["journey", "journeys"], order: 40 },
  },
  help: "Athena reads which Tube, Elizabeth line, Overground and DLR lines are disrupted, for the briefing and your commute. In London, Leave by asks TfL's Journey Planner how long the trip takes, sending two map coordinates and the time you need to arrive. It never sends a name, an address or what the event is.",
  live: {
    meta: "Line status and London journey times",
    foot: "Athena sends TfL two coordinates and an arrival time, never a name or an address.",
    added: { title: "Athena uses it now", sentence: "The briefing says when your lines are disrupted, and Leave by in London uses TfL's journey times." },
  },
});
