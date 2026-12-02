// Google Maps links in a note (lib/sources/types.ts EmbedRule.read). No player, so nothing loads from Google in a note:
// the app shows Athena's own still of the spot (GET /api/link-map), and "Open map" opens the maps app the owner picked
// for this device in Settings (lib/embeds.ts mapAppUrl).
import { latLng, PAIR, words, type Player } from "../_shared/players";

/** Coordinates and a place name from a Google Maps address, when it has them. */
function googleSpot(u: URL): { at?: { lat: number; lng: number }; name?: string; q?: string } {
  const out: { at?: { lat: number; lng: number }; name?: string; q?: string } = {};
  // A dropped pin's exact spot: …!3d51.5!4d-0.12
  const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(u.pathname + u.search);
  const view = /\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(u.pathname);
  const query = u.searchParams.get("q") ?? u.searchParams.get("query") ?? u.searchParams.get("ll") ?? u.searchParams.get("center") ?? u.searchParams.get("destination");
  const pair = query ? PAIR.exec(query) : null;
  out.at = latLng(pin?.[1], pin?.[2]) ?? latLng(pair?.[1], pair?.[2]) ?? latLng(view?.[1], view?.[2]);
  const place = /\/maps\/place\/([^/@]+)/.exec(u.pathname)?.[1];
  out.name = words(place);
  if (query && !pair) out.q = query.trim().slice(0, 200);
  out.name ??= out.q;
  return out;
}

export function googleMaps(u: URL, host: string): Player | null {
  const isMaps = /^(www\.|maps\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host) && (host.startsWith("maps.") || u.pathname === "/maps" || u.pathname.startsWith("/maps/"));
  if (!isMaps) return null;
  const openUrl = u.toString();
  // Google's own "Embed a map" address, pasted as an address (never as HTML): only its spot is read.
  if (u.pathname === "/maps/embed" && host === "www.google.com") {
    const pb = u.searchParams.get("pb");
    if (!pb || !/^[A-Za-z0-9!._%:-]{1,1500}$/.test(pb)) return null;
    const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(pb) ?? /!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/.exec(pb);
    const at = pin ? (pin[0].startsWith("!2d") ? latLng(pin[2], pin[1]) : latLng(pin[1], pin[2])) : undefined;
    return { kind: "map", embedUrl: null, aspect: 4 / 3, openUrl, ...(at ? { at } : {}), allow: "" };
  }
  const spot = googleSpot(u);
  if (!spot.at && !spot.q) return null;
  // Like Apple Maps: no player, so nothing loads from Google in a note.
  return {
    kind: "map",
    embedUrl: null,
    aspect: 4 / 3,
    ...(spot.name ? { title: spot.name } : {}),
    openUrl,
    ...(spot.at ? { at: spot.at } : {}),
    allow: "",
  };
}
