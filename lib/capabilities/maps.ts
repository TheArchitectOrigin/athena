/**
 * Map tiles: the squares of map a day's map, a Place's mini map and a map link's still are drawn on
 * (lib/static-map.ts). A service: the owner picks which source draws them in Settings → Services
 * (lib/source-settings.ts). A source provides it when a connection lists "map.tiles", says what its maps look like
 * below, and implements it in its server half (./maps.server.ts). A tile source is only ever sent tile numbers (zoom,
 * x, y) and its key: never a place.
 *
 * Pure: shared by the app, the server and the manifests.
 */

export type MapTheme = "light" | "dark";

/** What a tile source says about itself in its manifest. */
export interface MapTilesMeta {
  /** What its maps look like, shown on Services: "Dataviz style, light and dark". */
  about: string;
}
