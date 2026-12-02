// Stadia Maps' server half: its tiles (lib/capabilities/maps.server.ts), and a new key drawn into the sample map
// before it's kept.
import { defineServer } from "../../netlify/lib/sources";
import { tileKeySettings, type MapTilesImplementation } from "../../lib/capabilities/maps.server";
import manifest from "./manifest";

export const TILES: MapTilesImplementation = {
  host: "tiles.stadiamaps.com",
  styles: { light: "alidade_smooth", dark: "alidade_smooth_dark" },
  attribution: "© Stadia Maps © OpenMapTiles © OpenStreetMap contributors",
  tile: (s, style, z, x, y) => {
    const key = s.values.api_key;
    return typeof key === "string" && key ? `https://tiles.stadiamaps.com/tiles/${style}/${z}/${x}/${y}@2x.png?api_key=${encodeURIComponent(key)}` : null;
  },
};

export default defineServer(manifest, { settings: tileKeySettings(manifest.label, TILES), capabilities: { "map.tiles": TILES } });
