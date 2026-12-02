// TripIt: the owner's trips, flights and stays, copied into Trips over OAuth 1.0 with their own TripIt app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const TRIPIT_API_URL = "https://api.tripit.com/v1";

export default defineSource({
  id: "tripit",
  label: "TripIt",
  tagline: "Your trips, flights and stays",
  icon: "suitcase",
  category: "travel",
  order: 730,
  regions: "*",
  hosts: ["api.tripit.com"],
  url: TRIPIT_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["trips"] }],
  capabilities: { trips: {} },
  // TripIt has no scopes: read-only is Athena's own rule (GETs only).
  scope: "",
  needsOwnClient: true,
  ownClientLabel: "TripIt",
  clientIdHint: "API key",
  clientFields: { id: "API key", secret: "API secret" },
  readTools: ["list_trips"],
  recipes: ["life-log", "custom"],
  lifeLog: { step: { order: 150, text: "TripIt: nothing to write. Its trips are already in Trips, so never call athena_trip_booking for them." } },
  ask: { tools: ["list_trips"], kind: "event", item: () => "event" },
  // Copied into Trips before the glance (./trips.ts): nothing left for Claude.
  glance: { tools: [], copied: true },
  help: "Make a free TripIt app once and paste its API key and secret. Your trips then appear in Trips. Athena never changes anything in TripIt.",
  saves: [
    { title: "Your trips", sub: "Each flight, stay, train and car hire, in Trips" },
    { title: "Changes", sub: "Athena picks up a moved time or new seat each evening" },
  ],
  savesTo: "Trips",
  setup: {
    minutes: 2,
    steps: [
      { title: "Make a TripIt app", sub: "Sign in with your TripIt account and create an app called Athena. Any website address works.", open: "https://www.tripit.com/developer" },
    ],
    paste: { title: "Paste the API key and secret here", sub: "TripIt shows both once the app is made." },
    heads_up: "Athena copies your trips into Trips. It never changes anything in TripIt.",
  },
});
