// OpenStreetMap as the maps app for "Open map" and "Directions" (lib/sources/types.ts DirectionsRule), on the web.
import type { DirectionsRule } from "../../lib/sources/types";
import { ll, params } from "../_shared/directions";

export const DIRECTIONS: DirectionsRule[] = [
  {
    app: "osm",
    name: "OpenStreetMap",
    defaultOn: ["android", "web"],
    open: (s) => (s.at ? `https://www.openstreetmap.org/?${params({ mlat: String(s.at.lat), mlon: String(s.at.lng) })}#map=17/${s.at.lat}/${s.at.lng}` : `https://www.openstreetmap.org/search?${params({ query: s.query })}`),
    directions: (s) => `https://www.openstreetmap.org/directions?${params({ to: ll(s) ?? s.query })}`,
  },
];
