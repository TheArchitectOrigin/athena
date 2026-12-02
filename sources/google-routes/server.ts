// Google Maps routes: its key check (netlify/lib/connectors/live-travel-direct.ts keyAdapter) and journey times for
// Leave by anywhere (transit.route, ./api.ts).
import { defineServer } from "../../netlify/lib/sources";
import { keyAdapter } from "../../netlify/lib/connectors/live-travel-direct";
import { googleCheck, googleRoute } from "./api";
import manifest from "./manifest";

export const googleKey = {
  provider: manifest.id,
  name: "Google",
  website: "https://developers.google.com/maps/documentation/routes",
  badKey: "Google didn't accept that key. Check the Routes API is turned on in the key's project and the key is allowed to use it, then paste it again under Edit.",
  request: googleCheck,
  // Google says a bad key with 400 (API_KEY_INVALID) and a key not allowed the Routes API with 403.
  refused: [400],
};

export default defineServer(manifest, { adapter: keyAdapter(googleKey), capabilities: { "transit.route": googleRoute } });
