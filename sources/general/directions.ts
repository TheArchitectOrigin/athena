// Maps apps the owner can pick for "Open map" and "Directions", with no folder of their own. One line each: its id
// (kept on the device as the pick), its name, the devices it's the choice on before the owner picks, and its two links.
// The spot is checked first (lib/embeds.ts): coordinates in range, a place's name or address of at most 200 characters.
// Fields: lib/sources/types.ts DirectionsRule.
import type { DirectionsRule, MapSpot } from "../../lib/sources/types";

const ll = (s: MapSpot) => (s.at ? `${s.at.lat},${s.at.lng}` : null);
const apple = (platform: string, p: URLSearchParams) => (platform === "apple" ? `maps://?${p}` : `https://maps.apple.com/?${p}`);
const params = (o: Record<string, string | null | undefined>) => new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1]));

export const DIRECTIONS: DirectionsRule[] = [
  // The Maps app on an Apple device, Apple Maps on the web anywhere else.
  { app: "apple", name: "Apple Maps", defaultOn: ["apple"], open: (s, pl) => apple(pl, params({ ll: ll(s), q: s.query })), directions: (s, pl) => apple(pl, params({ daddr: ll(s) ?? s.query })) },
  // The app on a phone that has it.
  { app: "google", name: "Google Maps", open: (s) => `https://www.google.com/maps/search/?${params({ api: "1", query: ll(s) ?? s.query })}`, directions: (s) => `https://www.google.com/maps/dir/?${params({ api: "1", destination: ll(s) ?? s.query })}` },
  {
    app: "osm",
    name: "OpenStreetMap",
    defaultOn: ["android", "web"],
    open: (s) => (s.at ? `https://www.openstreetmap.org/?${params({ mlat: String(s.at.lat), mlon: String(s.at.lng) })}#map=17/${s.at.lat}/${s.at.lng}` : `https://www.openstreetmap.org/search?${params({ query: s.query })}`),
    directions: (s) => `https://www.openstreetmap.org/directions?${params({ to: ll(s) ?? s.query })}`,
  },
];
