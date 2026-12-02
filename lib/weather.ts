/**
 * The day's weather, in one line for the Life log ("14° and rain in London"), House's daily means, today's hours for
 * the briefing and the days ahead for Ask.
 *
 * The weather capability (lib/capabilities/weather.ts) answers: the first source that provides `weather` and covers
 * the place (Open-Meteo, sources/open-meteo/, covers everywhere). Only coordinates and dates are sent, or a town's
 * name, never anything about the owner. Figures are SI (°C, mm, m/s).
 *
 * Past days are cached per day and place (location_cache, sealed: together they say where you were), so a day is
 * fetched once. Today isn't cached: it isn't over. Forecasts aren't cached: they change.
 */
import { sealText, openStrict, blindIndex, dataKeyConfigured } from "./data-box";
import { qRaw } from "./db";
import { daysBetween, SETTLED_DAYS, weatherWords, type DayWeather, type ForecastDay, type ForecastHour, type WeatherCapability, type WeatherOffer } from "./capabilities/weather";
import { SOURCE_MANIFESTS } from "../sources/index";
import type { Spot } from "./capabilities/transit";
import { GeocodeBusy } from "./capabilities/geocode";
import { geocoders, type Geocoder } from "./capabilities/geocode.server";
import { temperatureIn } from "./region";

export type { DayWeather, ForecastDay, ForecastHour } from "./capabilities/weather";
export { WAKING_HOURS, weatherWords } from "./capabilities/weather";

/** "14° and rain in London"; without a town, "14° and rain". In the owner's unit (°F in the United States). */
export function weatherLine(w: DayWeather, town?: string | null): string {
  return `${temperatureIn(w.high)}° and ${weatherWords(w.code)}${town ? ` in ${town}` : ""}`;
}

/** A weather line weatherLine could have written. */
export const WEATHER_LINE = /^-?\d{1,3}° and (sunny|sun and cloud|cloudy|fog|drizzle|rain|snow|thunderstorms)( in .{1,80})?$/;

/** Which source answers for a place, or null when none covers it. Tests pass their own; by default the registry's (netlify/lib/capability-offers.ts). */
export type WeatherSourceFor = (spot: Spot) => Promise<WeatherOffer | null>;

const registered: WeatherSourceFor = async (spot) => {
  const { weatherSourceFor } = await import("../netlify/lib/capability-offers");
  return weatherSourceFor(spot);
};

/** How many days ahead, today included, the furthest-reaching weather source forecasts: no source answers past it. */
export function forecastReach(): number {
  return Math.max(1, ...SOURCE_MANIFESTS.flatMap((m) => (m.capabilities.weather ? [(m.capabilities.weather as unknown as WeatherCapability).days] : [])));
}

/** The source for a spot: the caller's choice, else the first registered one that covers it. Null when none does. Never throws. */
export async function weatherSource(spot: Spot, opts: { source?: WeatherSourceFor } = {}): Promise<WeatherOffer | null> {
  return (opts.source ?? registered)(spot).catch(() => null);
}

export interface WeatherCache {
  get(key: string): Promise<DayWeather | null>;
  set(key: string, value: DayWeather): Promise<void>;
}

/** Sealed in location_cache under a blind index of "wx:<day>:<place>". Nothing cached without the data key. */
export const dbWeatherCache: WeatherCache = {
  async get(key) {
    const k = blindIndex("other", `wx:${key}`);
    if (!k) return null;
    const [row] = await qRaw<{ sealed: string }>(`SELECT sealed FROM location_cache WHERE key = $1`, [k]);
    if (!row) return null;
    try {
      return JSON.parse(openStrict(row.sealed)) as DayWeather;
    } catch {
      return null;
    }
  },
  async set(key, value) {
    const k = blindIndex("other", `wx:${key}`);
    if (!k || !dataKeyConfigured()) return;
    await qRaw(`INSERT INTO location_cache (key, sealed) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET sealed = EXCLUDED.sealed`, [k, sealText(JSON.stringify(value))]);
  },
};

export interface WeatherAsk {
  date: string;
  lat: number;
  lng: number;
  /** What the cache calls this place (an Athena place id, or rounded coordinates). */
  place: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Weather for each (day, place) asked, from the cache or the place's source: one ask per place for all its days.
 * Days that can't be had are left out (tried again next time). Today and later are never asked.
 */
export async function weatherFor(
  asks: WeatherAsk[],
  opts: { today: string; cache?: WeatherCache; fetch?: typeof fetch; deadline?: number; source?: WeatherSourceFor },
): Promise<Map<string, DayWeather>> {
  const cache = opts.cache ?? dbWeatherCache;
  const fetchImpl = opts.fetch ?? fetch;
  const out = new Map<string, DayWeather>();
  const key = (a: WeatherAsk) => `${a.date}:${a.place}`;
  const missing = new Map<string, WeatherAsk[]>();
  for (const a of asks) {
    if (a.date >= opts.today || out.has(key(a))) continue;
    const hit = await cache.get(key(a));
    if (hit) {
      out.set(key(a), hit);
      continue;
    }
    missing.set(a.place, [...(missing.get(a.place) ?? []), a]);
  }
  for (const list of missing.values()) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    const spot = { lat: list[0].lat, lng: list[0].lng };
    const src = await weatherSource(spot, opts);
    if (!src) continue;
    const got = await src.implementation.past(spot, list.map((a) => a.date), opts.today, { key: src.key, fetch: fetchImpl }).catch(() => new Map<string, DayWeather>());
    for (const a of list) {
      const w = got.get(a.date);
      if (!w) continue;
      out.set(key(a), w);
      await cache.set(key(a), w);
    }
  }
  return out;
}

/** A month of daily means for one place, as cached. */
export interface MonthMeans {
  /** Day of the month ("01") to °C. */
  days: Record<string, number>;
}

export interface MeanCache {
  get(key: string): Promise<MonthMeans | null>;
  set(key: string, value: MonthMeans): Promise<void>;
}

/** Sealed in location_cache like the day's weather, under a blind index of "wxmean:<month>:<place>". */
export const dbMeanCache: MeanCache = {
  async get(key) {
    const k = blindIndex("other", `wxmean:${key}`);
    if (!k) return null;
    const [row] = await qRaw<{ sealed: string }>(`SELECT sealed FROM location_cache WHERE key = $1`, [k]);
    if (!row) return null;
    try {
      return JSON.parse(openStrict(row.sealed)) as MonthMeans;
    } catch {
      return null;
    }
  },
  async set(key, value) {
    const k = blindIndex("other", `wxmean:${key}`);
    if (!k || !dataKeyConfigured()) return;
    await qRaw(`INSERT INTO location_cache (key, sealed) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET sealed = EXCLUDED.sealed`, [k, sealText(JSON.stringify(value))]);
  },
};

const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/**
 * The daily mean temperature at one spot for every day in [from, to] before today, for House's heating degree days.
 * Same rules as weatherFor. Cached a whole month at a time, once every day of it is settled, so two years is about
 * 24 cache reads and at most two requests. Days that can't be had are left out.
 */
export async function dailyMeans(
  spot: { lat: number; lng: number },
  fromDay: string,
  to: string,
  opts: { today: string; cache?: MeanCache; fetch?: typeof fetch; source?: WeatherSourceFor },
): Promise<Map<string, number>> {
  // Whole months, so each can be cached.
  const from = `${fromDay.slice(0, 7)}-01`;
  const cache = opts.cache ?? dbMeanCache;
  const fetchImpl = opts.fetch ?? fetch;
  const place = `${round2(spot.lat).toFixed(2)},${round2(spot.lng).toFixed(2)}`;
  const last = to < opts.today ? to : addDay(opts.today, -1);
  const out = new Map<string, number>();
  if (last < from) return out;
  const want: string[] = [];
  const settled = (month: string) => daysBetween(monthEnd(month), opts.today) > SETTLED_DAYS;
  for (let m = from.slice(0, 7); m <= last.slice(0, 7); m = addDay(monthEnd(m), 1).slice(0, 7)) {
    const hit = settled(m) ? await cache.get(`${m}:${place}`) : null;
    for (let d = `${m}-01`; d <= last && d.slice(0, 7) === m; d = addDay(d, 1)) {
      const t = hit?.days[d.slice(8, 10)];
      if (t !== undefined) out.set(d, t);
      else want.push(d);
    }
  }
  if (!want.length) return out;
  const src = await weatherSource(spot, opts);
  if (!src) return out;
  const got = await src.implementation.past(spot, want, opts.today, { key: src.key, fetch: fetchImpl, mean: true }).catch(() => new Map<string, DayWeather>());
  const months = new Map<string, MonthMeans>();
  for (const d of want) {
    const t = got.get(d)?.mean;
    if (t === undefined) continue;
    out.set(d, t);
  }
  // A month goes in the cache only when it's settled and every one of its days is in hand.
  for (const m of new Set(want.map((d) => d.slice(0, 7)))) {
    if (!settled(m)) continue;
    const days: Record<string, number> = {};
    let all = true;
    for (let d = `${m}-01`; d <= monthEnd(m); d = addDay(d, 1)) {
      const t = out.get(d);
      if (t === undefined) {
        all = false;
        break;
      }
      days[d.slice(8, 10)] = t;
    }
    if (all) months.set(m, { days });
  }
  for (const [m, v] of months) await cache.set(`${m}:${place}`, v);
  return out;
}

const addDay = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Today's forecast for the waking hours (07:00 to 22:00), for the morning briefing. null when it can't be had, so the caller falls back. */
export async function forecastToday(spot: Spot, opts: { date: string; fetch?: typeof fetch; source?: WeatherSourceFor }): Promise<ForecastHour[] | null> {
  const src = await weatherSource(spot, opts);
  return src ? src.implementation.hours(spot, opts.date, { key: src.key, fetch: opts.fetch ?? fetch }).catch(() => null) : null;
}

/** The daily forecast for a spot, for Ask's weather tool. null when it can't be had. */
export async function forecastDays(spot: Spot, opts: { from: string; to: string; fetch?: typeof fetch; source?: WeatherSourceFor }): Promise<ForecastDay[] | null> {
  const src = await weatherSource(spot, opts);
  return src ? src.implementation.days(spot, opts.from, opts.to, { key: src.key, fetch: opts.fetch ?? fetch }).catch(() => null) : null;
}

/** The place-search sources to ask, in order. Tests pass their own; by default the Place search service's. */
export type TownFinder = () => Promise<Geocoder[]>;

/**
 * A town or city by name ("Lisbon"), through Place search (Settings → Services). Only the name is sent. null when
 * nothing matches or no source answered.
 */
export async function findTown(name: string, opts: { fetch?: typeof fetch; finder?: TownFinder } = {}): Promise<{ lat: number; lng: number; town: string } | null> {
  const clean = name.replace(/[^\p{L}\p{N} ,.'-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (clean.length < 2) return null;
  for (const g of await (opts.finder ?? (() => geocoders()))().catch(() => [])) {
    try {
      const hit = (await g.impl.search(g.settings, clean, { fetch: opts.fetch ?? fetch, limit: 1 }))[0];
      return hit ? { lat: hit.lat, lng: hit.lng, town: hit.label } : null;
    } catch (error) {
      if (!(error instanceof GeocodeBusy)) return null;
    }
  }
  return null;
}
