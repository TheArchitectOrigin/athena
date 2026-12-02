// Google Maps as the maps app for "Open map" and "Directions" (lib/sources/types.ts DirectionsRule): the app on a phone
// that has it, the web anywhere else.
import type { DirectionsRule } from "../../lib/sources/types";
import { ll, params } from "../_shared/directions";

export const DIRECTIONS: DirectionsRule[] = [
  { app: "google", name: "Google Maps", open: (s) => `https://www.google.com/maps/search/?${params({ api: "1", query: ll(s) ?? s.query })}`, directions: (s) => `https://www.google.com/maps/dir/?${params({ api: "1", destination: ll(s) ?? s.query })}` },
];
