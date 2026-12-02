// OpenStreetMap's Nominatim: where an address or a town is, and what's at a spot. No key; its usage policy asks for
// an app name and at most one request a second, which lib/places-visits.ts keeps to across this process. This is the
// only file that knows Nominatim's URLs and answers.
import { GeocodeBusy, isGeoHit, type GeoHit, type SpotFound } from "../../lib/capabilities/geocode";

export const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
export const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
/** Says what's asking and nothing about who: Nominatim's policy asks for an app name. */
export const NOMINATIM_AGENT = "Athena-personal-notes/1.0 (self-hosted day log; lookups cached)";
const TIMEOUT_MS = 10_000;

/** Map features that are a place in their own right: a venue, a park, a landmark. A building's name isn't one. */
const POI = new Set(["amenity", "shop", "leisure", "tourism", "historic", "natural", "aeroway", "railway", "craft", "club", "office", "man_made", "waterway"]);

const drop = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as Array<keyof T>) if (o[k] === undefined) delete o[k];
  return o;
};

/** A reverse lookup's answer, read: a venue's name, or only its area. Null when Nominatim knows nothing there. */
export function readReverse(body: unknown): SpotFound | null {
  const r = body as { name?: string; category?: string; type?: string; address?: Record<string, string>; error?: string } | null;
  if (!r || r.error) return null;
  const a = r.address ?? {};
  const town = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county;
  const area = a.neighbourhood ?? a.suburb ?? a.quarter ?? a.city_district ?? a.village ?? a.town ?? a.city;
  const road = a.road ? `${a.house_number ? `${a.house_number} ` : ""}${a.road}` : undefined;
  const address = [road, a.postcode, town].filter(Boolean).join(", ") || undefined;
  const name = r.name?.trim() && r.category && POI.has(r.category) ? r.name.trim().slice(0, 120) : undefined;
  if (!name && !area) return null;
  return drop({ name, area: name ? undefined : area, town, address, type: r.type });
}

/** A search's answer, read: each hit with a short label ("Lisbon, Portugal"). */
export function readSearch(body: unknown): GeoHit[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((r: { lat?: string; lon?: string; name?: string; display_name?: string; address?: Record<string, string> }) => {
    const first = (r.name?.trim() || r.display_name?.split(",")[0]?.trim() || "").slice(0, 80);
    const hit = { lat: Number(r.lat), lng: Number(r.lon), label: [first, r.address?.country].filter(Boolean).join(", ").slice(0, 120) };
    return isGeoHit(hit) ? [hit] : [];
  });
}

async function ask(url: string, f: typeof fetch): Promise<unknown> {
  let res: Response;
  try {
    res = await f(url, { headers: { "User-Agent": NOMINATIM_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new GeocodeBusy("unreachable");
  }
  if (res.status === 429 || res.status === 403 || res.status >= 500) throw new GeocodeBusy(String(res.status));
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

/** Where `query` is. Only the query goes, cut to 300 characters. */
export async function search(query: string, f: typeof fetch, limit = 1): Promise<GeoHit[]> {
  const q = query.trim().slice(0, 300);
  if (q.length < 2) return [];
  const qs = new URLSearchParams({ format: "jsonv2", q, limit: String(Math.max(1, Math.min(limit, 10))), addressdetails: "1", "accept-language": "en" });
  return readSearch(await ask(`${NOMINATIM_SEARCH_URL}?${qs}`, f));
}

/** What's at a spot, asked at about a metre. */
export async function reverse(lat: number, lng: number, f: typeof fetch): Promise<SpotFound | null> {
  const qs = new URLSearchParams({ format: "jsonv2", lat: lat.toFixed(5), lon: lng.toFixed(5), zoom: "18", addressdetails: "1", "accept-language": "en" });
  return readReverse(await ask(`${NOMINATIM_REVERSE_URL}?${qs}`, f));
}
