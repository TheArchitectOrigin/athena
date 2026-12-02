// Apple Maps as the maps app for "Open map" and "Directions" (lib/sources/types.ts DirectionsRule): the Maps app on an
// Apple device, Apple Maps on the web anywhere else.
import type { DirectionsRule } from "../../lib/sources/types";
import { ll, params } from "../_shared/directions";

const apple = (platform: string, p: URLSearchParams) => (platform === "apple" ? `maps://?${p}` : `https://maps.apple.com/?${p}`);

export const DIRECTIONS: DirectionsRule[] = [
  { app: "apple", name: "Apple Maps", defaultOn: ["apple"], open: (s, pl) => apple(pl, params({ ll: ll(s), q: s.query })), directions: (s, pl) => apple(pl, params({ daddr: ll(s) ?? s.query })) },
];
