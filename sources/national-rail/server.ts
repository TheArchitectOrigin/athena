// National Rail: its key check (netlify/lib/connectors/live-travel-direct.ts keyAdapter) and live departures for
// train bookings (transit.departures, ./board.ts).
import { defineServer } from "../../netlify/lib/sources";
import { keyAdapter } from "../../netlify/lib/connectors/live-travel-direct";
import { nationalRailCheck, nationalRailDepartures } from "./board";
import manifest from "./manifest";

export const nationalRailKey = {
  provider: manifest.id,
  name: "National Rail",
  website: "https://raildata.org.uk",
  badKey: "National Rail didn't accept that key. Copy the consumer key from the Live Departure Board product's Specification tab and paste it again under Edit.",
  request: nationalRailCheck,
};

export default defineServer(manifest, { adapter: keyAdapter(nationalRailKey), capabilities: { "transit.departures": nationalRailDepartures } });
