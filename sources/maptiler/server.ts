// MapTiler's server half: its tiles (lib/capabilities/maps.server.ts), and a new key drawn into the sample map before
// it's kept.
import { defineServer } from "../../netlify/lib/sources";
import { tileKeySettings, type MapTilesImplementation } from "../../lib/capabilities/maps.server";
import manifest from "./manifest";

export const TILES: MapTilesImplementation = {
  host: "api.maptiler.com",
  styles: { light: "dataviz", dark: "dataviz-dark" },
  attribution: "© MapTiler © OpenStreetMap contributors",
  tile: (s, style, z, x, y) => {
    const key = s.values.api_key;
    return typeof key === "string" && key ? `https://api.maptiler.com/maps/${style}/256/${z}/${x}/${y}@2x.png?key=${encodeURIComponent(key)}` : null;
  },
};

export default defineServer(manifest, { settings: tileKeySettings(manifest.label, TILES), capabilities: { "map.tiles": TILES } });
