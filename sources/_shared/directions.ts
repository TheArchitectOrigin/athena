// What the maps apps' links share (lib/sources/types.ts DirectionsRule): a spot's coordinates as "lat,lng", and query
// parameters with the empty ones left out.
import type { MapSpot } from "../../lib/sources/types";

export const ll = (s: MapSpot) => (s.at ? `${s.at.lat},${s.at.lng}` : null);
export const params = (o: Record<string, string | null | undefined>) => new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1]));
