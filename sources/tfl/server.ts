// TfL: its key check (netlify/lib/connectors/live-travel-direct.ts keyAdapter), the Journey Planner in London
// (transit.route) and line status (transit.lines), both in ./api.ts.
import { defineServer } from "../../netlify/lib/sources";
import { keyAdapter } from "../../netlify/lib/connectors/live-travel-direct";
import { tflCheck, tflLines, tflRoute } from "./api";
import manifest from "./manifest";

export const tflKey = {
  provider: manifest.id,
  name: "TfL",
  website: "https://api-portal.tfl.gov.uk",
  badKey: "TfL didn't accept that key. Copy the primary key from your profile at api-portal.tfl.gov.uk and paste it again under Edit.",
  request: tflCheck,
};

export default defineServer(manifest, { adapter: keyAdapter(tflKey), capabilities: { "transit.route": tflRoute, "transit.lines": tflLines } });
