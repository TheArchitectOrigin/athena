/**
 * Players for the providers in embeds.ts whose addresses take more than one line to read. Each takes the pasted
 * address (https, no credentials; lib/embeds.ts readUrl) and its lower-case host, and builds the player's address
 * from the ids in it, on the provider's own embed host. Query strings from the paste are never carried over, except
 * the few that choose what plays (a Vimeo privacy hash, a Figma node). A provider with a folder of its own keeps its
 * player there (sources/youtube/player.ts); what they share is in sources/_shared/players.ts.
 *
 * Maps never get a player. Apple Maps has none, and Google Maps gets none either, so nothing loads from Google in a
 * note: both have a null embedUrl. The app shows Athena's own still of the spot (GET /api/link-map), and "Open map"
 * opens the maps app the owner picked for this device in Settings (lib/embeds.ts mapAppUrl).
 */
import { decodeSafe, on, VIDEO_ALLOW, words, type Player } from "../_shared/players";

// ---------- providers ----------

export function vimeo(u: URL, host: string): Player | null {
  if (!on(host, "vimeo.com")) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  let hash: string | undefined;
  if (host === "player.vimeo.com") {
    if (parts[0] !== "video") return null;
    id = parts[1];
    hash = u.searchParams.get("h") ?? undefined;
  } else {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), vimeo.com/channels/x/123, vimeo.com/groups/x/videos/123, vimeo.com/showcase/x/video/123
    const at = parts.findIndex((p) => /^\d{5,12}$/.test(p));
    if (at < 0) return null;
    id = parts[at];
    const next = parts[at + 1];
    if (next && /^[0-9a-f]{6,20}$/i.test(next)) hash = next;
    hash ??= u.searchParams.get("h") ?? undefined;
  }
  if (!id || !/^\d{5,12}$/.test(id)) return null;
  const h = hash && /^[0-9a-f]{6,20}$/i.test(hash) ? `?h=${hash}` : "";
  return { kind: "video", embedUrl: `https://player.vimeo.com/video/${id}${h}`, aspect: 16 / 9, openUrl: u.toString(), allow: VIDEO_ALLOW };
}

export function loom(u: URL, host: string): Player | null {
  if (!on(host, "loom.com")) return null;
  const [kind, id] = u.pathname.split("/").filter(Boolean);
  if ((kind !== "share" && kind !== "embed") || !id || !/^[0-9a-f]{32}$/i.test(id)) return null;
  return { kind: "video", embedUrl: `https://www.loom.com/embed/${id.toLowerCase()}`, aspect: 16 / 9, openUrl: u.toString(), allow: VIDEO_ALLOW };
}

function latLng(lat: string | number | undefined, lng: string | number | undefined): { lat: number; lng: number } | undefined {
  const a = Number(lat);
  const b = Number(lng);
  if (lat === undefined || lng === undefined || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return undefined;
  if (a === 0 && b === 0) return undefined;
  return { lat: Math.round(a * 1e6) / 1e6, lng: Math.round(b * 1e6) / 1e6 };
}

const PAIR = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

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

export function appleMaps(u: URL, host: string): Player | null {
  if (host !== "maps.apple.com" && host !== "maps.apple") return null;
  const p = u.searchParams;
  const pair = (k: string) => {
    const m = PAIR.exec(p.get(k) ?? "");
    return m ? latLng(m[1], m[2]) : undefined;
  };
  const at = pair("ll") ?? pair("coordinate") ?? pair("sll") ?? pair("q") ?? pair("daddr") ?? latLng(p.get("latitude") ?? undefined, p.get("longitude") ?? undefined);
  const name = words(p.get("q") && !PAIR.test(p.get("q")!) ? p.get("q")! : (p.get("name") ?? p.get("address") ?? undefined));
  if (!at && !name) return null;
  return { kind: "map", embedUrl: null, aspect: 4 / 3, ...(name ? { title: name } : {}), openUrl: u.toString(), ...(at ? { at } : {}), allow: "" };
}

const FIGMA_TYPES: Record<string, string> = { file: "design", design: "design", proto: "proto", board: "board", slides: "slides", deck: "slides" };

export function figma(u: URL, host: string): Player | null {
  if (host !== "figma.com" && host !== "www.figma.com" && host !== "embed.figma.com") return null;
  const [type, key, slug] = u.pathname.split("/").filter(Boolean);
  const kind = FIGMA_TYPES[type];
  if (!kind || !key || !/^[A-Za-z0-9]{10,64}$/.test(key)) return null;
  const params = new URLSearchParams();
  const node = u.searchParams.get("node-id");
  if (node && /^[0-9]+[-:][0-9]+$/.test(node)) params.set("node-id", node);
  params.set("embed-host", "athena");
  const name = words(slug);
  return {
    kind: "canvas",
    embedUrl: `https://embed.figma.com/${kind}/${key}${slug ? `/${encodeURIComponent(decodeSafe(slug))}` : ""}?${params}`,
    aspect: 16 / 9,
    ...(name ? { title: name } : {}),
    openUrl: `https://www.figma.com/${kind}/${key}${slug ? `/${encodeURIComponent(decodeSafe(slug))}` : ""}${node && params.has("node-id") ? `?node-id=${node}` : ""}`,
    allow: "fullscreen; clipboard-write",
  };
}

/** A published Framer site (name.framer.website, name.framer.app). The editor and custom domains aren't recognised. */
export function framer(u: URL, host: string): Player | null {
  const m = /^([a-z0-9][a-z0-9-]{0,62})\.framer\.(website|app)$/.exec(host);
  if (!m) return null;
  const path = u.pathname.replace(/\/+$/, "");
  const embedUrl = `https://${host}${path}`;
  return { kind: "canvas", embedUrl, aspect: 16 / 10, openUrl: embedUrl || `https://${host}/`, allow: "fullscreen" };
}
