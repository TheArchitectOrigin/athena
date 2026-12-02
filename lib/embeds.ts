/**
 * Embeds for rich links: which pasted addresses have a player, and the
 * player's official embed address. Pure and shared with the app: no network,
 * no DOM.
 *
 * The providers come from sources: a manifest's `embeds`, and
 * sources/general/embeds.ts for those with no folder of their own (one line
 * each). They're read by kind (video, audio, map, canvas), then in manifest
 * order, then line by line. Anything else isn't embeddable and shows as a
 * Card or a Link.
 *
 * Rules:
 *  - Only an address is ever read, never pasted HTML. Text holding "<" (an
 *    `<iframe>` snippet) is refused outright, so nothing a page or a person
 *    pastes is ever put into a note as markup.
 *  - The embed address is built from the ids in the address, on the
 *    provider's own embed host. A one-line provider's `from` and `to` carry
 *    only the path's parts over, never the query string.
 *  - Hosts match exactly or as a subdomain at a dot: "youtube.com.example"
 *    isn't YouTube.
 *  - A player loads only from its provider's `frames`: the CSP `frame-src`
 *    in netlify.toml, which `npm run sources:index` writes from them.
 */
import { SOURCE_MANIFESTS } from "../sources/index";
import type { DirectionsRule, EmbedRule, MapSpot } from "./sources/types";

export { startSeconds } from "../sources/_shared/players";

/** A provider's id, from its embed line: "loom". */
export type EmbedProvider = string;

/** What the player is, for its still and its button: Play (video), Listen (audio), Open map, Open file or Open site (canvas). */
export type EmbedKind = "video" | "audio" | "map" | "canvas";

export interface Embed {
  provider: EmbedProvider;
  kind: EmbedKind;
  /** The player's address (https, on the provider's embed host), or null for a map: Athena's still and "Open map" instead (Google Maps and Apple Maps). */
  embedUrl: string | null;
  /** Width over height (16/9 for a video). Null for a fixed-height player: see `height`. */
  aspect: number | null;
  /** CSS pixels, for players that are a fixed-height row (Spotify, Apple Music). */
  height?: number;
  /** A title read from the address itself (a Maps place, an Apple Music album), when there is one. */
  title?: string;
  /** The address to open in the provider's own app or site: the paste, tidied to https. */
  openUrl: string;
  /** Coordinates read from a map address, for Athena's still. */
  at?: { lat: number; lng: number };
  /** The iframe's `allow` list: only what this player needs. */
  allow: string;
}

/** host is `domain` or a subdomain of it, at a dot. */
const on = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

const ALLOW: Record<EmbedKind, string> = { video: "autoplay; encrypted-media; fullscreen; picture-in-picture", audio: "autoplay; encrypted-media; fullscreen", map: "", canvas: "fullscreen" };
const MAX_URL = 2048;
const PART = /^[A-Za-z0-9_-]{1,128}$/;

/** A one-line provider's `from` as a reader: "video.example.com/v/{id}" → the player at `to` with {id} filled in. */
function patternReader(rule: EmbedRule): NonNullable<EmbedRule["read"]> {
  const [domain, ...want] = rule.from!.replace(/^https?:\/\//, "").split("/").filter(Boolean);
  return (u, host) => {
    if (!on(host, domain.toLowerCase())) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length !== want.length) return null;
    const got: Record<string, string> = {};
    for (let i = 0; i < want.length; i++) {
      const name = /^\{([a-z]+)\}$/i.exec(want[i])?.[1];
      if (name ? !PART.test(parts[i]) : parts[i] !== want[i]) return null;
      if (name) got[name] = parts[i];
    }
    const embedUrl = rule.to!.replace(/\{([a-z]+)\}/gi, (m, k: string) => got[k] ?? m);
    if (/\{[a-z]+\}/i.test(embedUrl) || !embedUrl.startsWith("https://")) return null;
    return { kind: rule.kind, embedUrl, aspect: rule.height ? null : (rule.aspect ?? 16 / 9), ...(rule.height ? { height: rule.height } : {}), openUrl: u.toString(), allow: rule.allow ?? ALLOW[rule.kind] };
  };
}

const KIND_ORDER: readonly EmbedKind[] = ["video", "audio", "map", "canvas"];

/** Every source's players: by kind, then by manifest order, then line by line (a stable sort). */
const PROVIDERS = [...SOURCE_MANIFESTS]
  .sort((a, b) => a.order - b.order)
  .flatMap((m) => m.embeds ?? [])
  .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  .flatMap((rule) => {
    const read = rule.read ?? (rule.from && rule.to ? patternReader(rule) : null);
    return read ? [{ rule, read }] : [];
  });

/** Every provider's id. */
export const EMBED_PROVIDERS: readonly EmbedProvider[] = PROVIDERS.map((p) => p.rule.provider);

/** A provider's line: its name, kind, mark and whether it's anyone's site. Undefined for one no source declares. */
export const embedRule = (provider: EmbedProvider): EmbedRule | undefined => PROVIDERS.find((p) => p.rule.provider === provider)?.rule;

/** Display names, for "Tap to load from {Provider}" and "Open in {Provider}". */
export const PROVIDER_NAMES: Readonly<Record<EmbedProvider, string>> = Object.fromEntries(PROVIDERS.map((p) => [p.rule.provider, p.rule.name]));

/** Every host a player loads from: the CSP `frame-src` allowlist in netlify.toml (npm run sources:index writes it). */
export const EMBED_FRAME_HOSTS: readonly string[] = [...new Set(PROVIDERS.flatMap((p) => p.rule.frames))];

/** The pasted address as a URL, or null: https or http only, no credentials, no markup. */
function readUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > MAX_URL || /[<>\s"]/.test(s)) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || (u.port && u.port !== "443" && u.port !== "80")) return null;
  u.protocol = "https:";
  u.port = "";
  return u;
}

/**
 * A pasted address's player, or null when it hasn't one. Takes the address
 * only: pasted HTML (an `<iframe>` snippet) is refused, never parsed.
 */
export function embedFor(raw: unknown): Embed | null {
  const u = readUrl(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  for (const { rule, read } of PROVIDERS) {
    const e = read(u, host);
    if (e) return { provider: rule.provider, ...e };
  }
  return null;
}

/** Whether a pasted address has a player (the switcher's Embed option). */
export function isEmbeddable(raw: unknown): boolean {
  return embedFor(raw) !== null;
}

/** Coordinates in a Google Maps or Apple Maps address, for Athena's still. Null for anything else. */
export function mapCoordinates(raw: unknown): { lat: number; lng: number } | null {
  const e = embedFor(raw);
  return e?.kind === "map" && e.at ? e.at : null;
}

// ---------- Opening a spot in the owner's maps app ----------

/** What kind of device this is, from its user agent: Apple (iPhone, iPad, Mac), Android, or another computer. */
export type MapPlatform = "apple" | "android" | "web";

/** The platform from a user agent string (navigator.userAgent). */
export function mapPlatform(userAgent: string | null | undefined): MapPlatform {
  const ua = userAgent ?? "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(ua)) return "apple";
  return "web";
}

/** Every maps app's line (a manifest's `directions`), in the registry's order. */
const MAP_RULES: readonly DirectionsRule[] = SOURCE_MANIFESTS.flatMap((m) => m.directions ?? []);

/** The maps apps "Open map" and "Directions" can open, picked per device in Settings → Maps and artwork, in the order Settings offers them. */
export const MAP_APPS: readonly MapApp[] = MAP_RULES.map((r) => r.app);
/** A maps app's id: "apple". */
export type MapApp = string;

/** Each maps app's name, for Settings: "Apple Maps". */
export const MAP_APP_NAMES: Readonly<Record<MapApp, string>> = Object.fromEntries(MAP_RULES.map((r) => [r.app, r.name]));

export const isMapApp = (v: unknown): v is MapApp => typeof v === "string" && MAP_APPS.includes(v);

/** Before the owner picks: the app whose line names this kind of device (Apple Maps on Apple devices, OpenStreetMap elsewhere). */
export const defaultMapApp = (platform: MapPlatform): MapApp => (MAP_RULES.find((r) => r.defaultOn?.includes(platform)) ?? MAP_RULES[0]).app;

/** The spot as a line sees it: coordinates in range, a query of at most 200 characters. Null with nothing to show. */
function mapSpot(spot: { at?: { lat: number; lng: number } | null; query?: string | null }): MapSpot | null {
  const at = spot.at && Number.isFinite(spot.at.lat) && Number.isFinite(spot.at.lng) && Math.abs(spot.at.lat) <= 90 && Math.abs(spot.at.lng) <= 180 ? spot.at : null;
  const query = (spot.query ?? "").replace(/[\u0000-\u001f()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || null;
  if (!at && !query) return null;
  return { ...(at ? { at } : {}), ...(query ? { query } : {}) };
}

const ruleFor = (app: MapApp) => MAP_RULES.find((r) => r.app === app) ?? MAP_RULES.find((r) => r.app === defaultMapApp("web"));

/**
 * A link that opens a spot (or, without coordinates, a search) in the maps
 * app the owner picked, from that app's line (sources/general/directions.ts
 * for apps with no folder of their own): Athena's still is the map in the
 * note, and "Open map" leaves for that app. Nothing here loads inside a note.
 * Null with nothing to show.
 */
export function mapAppUrl(spot: { at?: { lat: number; lng: number } | null; query?: string | null }, app: MapApp, platform: MapPlatform = "web"): string | null {
  const s = mapSpot(spot);
  const rule = ruleFor(app);
  return s && rule ? rule.open(s, platform) : null;
}

/** Directions to a spot from where the owner is, in the maps app they picked. Null with nothing to show. */
export function directionsUrl(spot: { at?: { lat: number; lng: number } | null; query?: string | null }, app: MapApp, platform: MapPlatform = "web"): string | null {
  const s = mapSpot(spot);
  const rule = ruleFor(app);
  return s && rule ? rule.directions(s, platform) : null;
}
