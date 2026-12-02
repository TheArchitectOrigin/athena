/**
 * The weather capability: past days (DayWeather), today's hours (ForecastHour), the days ahead (ForecastDay) and,
 * optionally, finding a town by name. Units are SI: °C, mm, m/s. Display converts (lib/briefing-writer.ts, Ask's
 * weather tool).
 *
 * Open-Meteo is built in (OPEN_METEO below): it needs no key or account, so it has no folder in sources/ and no entry
 * in the "Add an account" directory. A source that provides `weather` (its manifest lists it, its server module
 * implements WeatherImplementation) is picked over it wherever it covers the place (pickWeather); Open-Meteo answers
 * everywhere else. Caching and the public functions are in lib/weather.ts.
 *
 * What leaves Athena for Open-Meteo: coordinates rounded to two decimals (about 1 km) and dates, or a town's name.
 */
import { pickOffer, type Offer, type Spot } from "./transit";

export interface DayWeather {
  /** The day's high, °C. */
  high: number;
  /** WMO weather code (the day's most significant). */
  code: number;
  /** Total rain and snow, mm. */
  wet?: number;
  /** The day's mean temperature, °C (House's heating degree days). */
  mean?: number;
}

/** One hour of today's forecast. */
export interface ForecastHour {
  /** Local time, "07:00". */
  time: string;
  /** °C. */
  temp: number;
  /** Rain and snow that hour, mm. */
  rain: number;
  /** Chance of rain, %, when the source gives it. */
  chance?: number;
  /** Wind at 10 m, m/s. */
  wind_ms: number;
}

/** One day of the forecast. */
export interface ForecastDay {
  date: string;
  /** "rain", "sun and cloud". */
  sky: string;
  /** °C. */
  high: number;
  low: number;
  /** Rain and snow over the day, mm. */
  rain_mm: number;
  /** The highest chance of rain in the day, %. */
  rain_chance?: number;
  /** Strongest wind, m/s. */
  wind_ms: number;
  sunrise?: string;
  sunset?: string;
}

/** What a manifest says under capabilities.weather. */
export interface WeatherCapability {
  /** How Athena names it: "Met Office". */
  name: string;
  /** How many days ahead it forecasts, today included. */
  days: number;
}

export interface WeatherImplementation {
  /** Does it forecast here? */
  covers(spot: Spot): boolean;
  /**
   * Each of `dates` (all before `today`) it can give, by date. Missing days are left out, to be tried again. With
   * `mean`, a day without its mean temperature counts as missing.
   */
  past(spot: Spot, dates: string[], today: string, c: { key: string | null; fetch: typeof fetch; mean?: boolean }): Promise<Map<string, DayWeather>>;
  /** The waking hours of `date` (07:00 to 22:00 local), or null. */
  hours(spot: Spot, date: string, c: { key: string | null; fetch: typeof fetch }): Promise<ForecastHour[] | null>;
  /** Each day from `from` to `to`, or null. */
  days(spot: Spot, from: string, to: string, c: { key: string | null; fetch: typeof fetch }): Promise<ForecastDay[] | null>;
  /** A town by name. Optional: Open-Meteo's is used for a source that has none. */
  geocode?(name: string, c: { key: string | null; fetch: typeof fetch }): Promise<{ lat: number; lng: number; town: string } | null>;
}

export type WeatherOffer = Offer<WeatherCapability, WeatherImplementation>;

/** What's wrong with a manifest's capabilities.weather, in words; empty when it's right. */
export function weatherCapabilityProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.weather: { name, days }"];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (k !== "name" && k !== "days") out.push(`capabilities.weather: unknown field ${k}`);
  if (typeof o.name !== "string" || !o.name.trim()) out.push("capabilities.weather.name: how Athena names it");
  if (typeof o.days !== "number" || !Number.isInteger(o.days) || o.days < 1) out.push("capabilities.weather.days: how many days ahead it forecasts, today included");
  return out;
}

/** WMO codes in a few plain words. */
export function weatherWords(code: number): string {
  if (code <= 1) return "sunny";
  if (code === 2) return "sun and cloud";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunderstorms";
  return "cloudy";
}

/** m/s to miles an hour, for display where the region uses them. */
export const mph = (ms: number): number => ms * 2.236936;

/** The waking hours a day's forecast gives: 07:00 to 22:00 inclusive. */
export const WAKING_HOURS = { from: 7, to: 22 } as const;

/** Each a range a reading must fall in, or it's left out. */
const SANE = { temp: [-90, 60], rain: [0, 500], wind: [0, 120] } as const;
const within = (n: number, [lo, hi]: readonly [number, number]) => Number.isFinite(n) && n >= lo && n <= hi;

/** A ForecastHour a source returned, checked; null when it isn't one. */
export function readForecastHour(raw: unknown): ForecastHour | null {
  const h = raw as ForecastHour;
  if (!h || typeof h.time !== "string" || !/^\d{2}:00$/.test(h.time) || !within(h.temp, SANE.temp) || !within(h.rain, SANE.rain) || !within(h.wind_ms, SANE.wind)) return null;
  if (h.chance !== undefined && !within(h.chance, [0, 100])) return null;
  return h;
}

/** A ForecastDay a source returned, checked; null when it isn't one. */
export function readForecastDay(raw: unknown): ForecastDay | null {
  const d = raw as ForecastDay;
  if (!d || typeof d.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || typeof d.sky !== "string") return null;
  if (!within(d.high, SANE.temp) || !within(d.low, SANE.temp) || d.low > d.high || !within(d.rain_mm, SANE.rain) || !within(d.wind_ms, SANE.wind)) return null;
  return d;
}

/** The weather source for a place: a registered one that covers it (see pickOffer for the order), else Open-Meteo. */
export function pickWeather(offers: readonly WeatherOffer[], spot: Spot, country: string | null): WeatherOffer {
  return pickOffer(offers, country, (o) => o.implementation.covers(spot)) ?? OPEN_METEO_OFFER;
}

// ---------- Open-Meteo, built in ----------

export const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
export const RECENT_URL = "https://api.open-meteo.com/v1/forecast";
export const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
/** Days newer than this many days ago are asked of the forecast API's recent past. */
export const ARCHIVE_LAG_DAYS = 6;
/** Open-Meteo forecasts this many days ahead, today included. */
export const FORECAST_DAYS = 16;

const round2 = (n: number) => Math.round(n * 100) / 100;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

interface Daily {
  time?: string[];
  temperature_2m_max?: Array<number | null>;
  temperature_2m_min?: Array<number | null>;
  temperature_2m_mean?: Array<number | null>;
  weather_code?: Array<number | null>;
  precipitation_sum?: Array<number | null>;
  precipitation_probability_max?: Array<number | null>;
  wind_speed_10m_max?: Array<number | null>;
  sunrise?: Array<string | null>;
  sunset?: Array<string | null>;
}

interface Hourly {
  time?: string[];
  temperature_2m?: Array<number | null>;
  precipitation?: Array<number | null>;
  precipitation_probability?: Array<number | null>;
  wind_speed_10m?: Array<number | null>;
}

async function getJson(url: URL, f: typeof fetch, timeout = 15_000): Promise<unknown | null> {
  try {
    const res = await f(url.toString(), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function fetchDaily(base: string, spot: Spot, from: string, to: string, f: typeof fetch): Promise<Map<string, DayWeather>> {
  const url = new URL(base);
  url.search = new URLSearchParams({
    latitude: String(round2(spot.lat)),
    longitude: String(round2(spot.lng)),
    start_date: from,
    end_date: to,
    daily: "temperature_2m_max,temperature_2m_mean,weather_code,precipitation_sum",
    timezone: "auto",
  }).toString();
  const out = new Map<string, DayWeather>();
  const d = ((await getJson(url, f)) as { daily?: Daily } | null)?.daily;
  for (const [i, day] of (d?.time ?? []).entries()) {
    const high = d?.temperature_2m_max?.[i];
    const code = d?.weather_code?.[i];
    if (typeof high !== "number" || typeof code !== "number") continue;
    const wet = d?.precipitation_sum?.[i];
    const mean = d?.temperature_2m_mean?.[i];
    out.set(day, { high, code, ...(typeof wet === "number" ? { wet } : {}), ...(typeof mean === "number" ? { mean } : {}) });
  }
  return out;
}

export const OPEN_METEO: WeatherImplementation = {
  covers: () => true,

  /** The archive for days it has (it runs about five days behind), then the forecast API's recent past (up to 90 days back) for the rest. */
  async past(spot, wanted, today, { fetch: f, mean }) {
    const dates = [...new Set(wanted)].sort();
    const old = dates.filter((d) => daysBetween(d, today) > ARCHIVE_LAG_DAYS);
    const got = old.length ? await fetchDaily(ARCHIVE_URL, spot, old[0], old[old.length - 1], f) : new Map<string, DayWeather>();
    const lacking = (d: string) => (mean ? got.get(d)?.mean === undefined : !got.has(d));
    const rest = dates.filter(lacking);
    if (rest.length && daysBetween(rest[0], today) <= 90)
      for (const [d, w] of await fetchDaily(RECENT_URL, spot, rest[0], rest[rest.length - 1], f)) if (lacking(d)) got.set(d, w);
    return new Map([...got].filter(([d]) => dates.includes(d)));
  },

  async hours(spot, date, { fetch: f }) {
    const url = new URL(RECENT_URL);
    url.search = new URLSearchParams({
      latitude: String(round2(spot.lat)),
      longitude: String(round2(spot.lng)),
      start_date: date,
      end_date: date,
      hourly: "temperature_2m,precipitation,precipitation_probability,wind_speed_10m",
      wind_speed_unit: "ms",
      timezone: "auto",
    }).toString();
    const h = ((await getJson(url, f)) as { hourly?: Hourly } | null)?.hourly;
    const out: ForecastHour[] = [];
    for (const [i, at] of (h?.time ?? []).entries()) {
      if (at.slice(0, 10) !== date) continue;
      const hour = Number(at.slice(11, 13));
      if (!(hour >= WAKING_HOURS.from && hour <= WAKING_HOURS.to)) continue;
      const temp = h?.temperature_2m?.[i];
      const rain = h?.precipitation?.[i];
      const wind = h?.wind_speed_10m?.[i];
      if (typeof temp !== "number" || typeof rain !== "number" || typeof wind !== "number") continue;
      const chance = h?.precipitation_probability?.[i];
      out.push({ time: at.slice(11, 16), temp, rain, ...(typeof chance === "number" ? { chance } : {}), wind_ms: wind });
    }
    return out.length ? out : null;
  },

  async days(spot, from, to, { fetch: f }) {
    const url = new URL(RECENT_URL);
    url.search = new URLSearchParams({
      latitude: String(round2(spot.lat)),
      longitude: String(round2(spot.lng)),
      start_date: from,
      end_date: to,
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset",
      wind_speed_unit: "ms",
      timezone: "auto",
    }).toString();
    const d = ((await getJson(url, f)) as { daily?: Daily } | null)?.daily;
    const out: ForecastDay[] = [];
    for (const [i, date] of (d?.time ?? []).entries()) {
      const code = d?.weather_code?.[i];
      const high = d?.temperature_2m_max?.[i];
      const low = d?.temperature_2m_min?.[i];
      if (typeof code !== "number" || typeof high !== "number" || typeof low !== "number") continue;
      const chance = d?.precipitation_probability_max?.[i];
      const rise = d?.sunrise?.[i];
      const set = d?.sunset?.[i];
      out.push({
        date,
        sky: weatherWords(code),
        high: Math.round(high),
        low: Math.round(low),
        rain_mm: Math.round((d?.precipitation_sum?.[i] ?? 0) * 10) / 10,
        ...(typeof chance === "number" ? { rain_chance: chance } : {}),
        wind_ms: Math.round((d?.wind_speed_10m_max?.[i] ?? 0) * 10) / 10,
        ...(typeof rise === "string" ? { sunrise: rise.slice(11, 16) } : {}),
        ...(typeof set === "string" ? { sunset: set.slice(11, 16) } : {}),
      });
    }
    return out.length ? out : null;
  },

  /** Only the name is sent. */
  async geocode(name, { fetch: f }) {
    const clean = name.replace(/[^\p{L}\p{N} ,.'-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    if (clean.length < 2) return null;
    const url = new URL(GEOCODE_URL);
    url.search = new URLSearchParams({ name: clean, count: "1", language: "en", format: "json" }).toString();
    const hit = ((await getJson(url, f, 10_000)) as { results?: Array<{ latitude?: unknown; longitude?: unknown; name?: unknown; country?: unknown }> } | null)?.results?.[0];
    if (typeof hit?.latitude !== "number" || typeof hit.longitude !== "number" || typeof hit.name !== "string") return null;
    return { lat: hit.latitude, lng: hit.longitude, town: [hit.name, typeof hit.country === "string" ? hit.country : ""].filter(Boolean).join(", ").slice(0, 120) };
  },
};

/** Open-Meteo as an offer: global, last in the directory, no key. */
export const OPEN_METEO_OFFER: WeatherOffer = {
  id: "open-meteo",
  source: "open_meteo",
  label: "Open-Meteo",
  regions: "*",
  order: Number.MAX_SAFE_INTEGER,
  capability: { name: "Open-Meteo", days: FORECAST_DAYS },
  implementation: OPEN_METEO,
  key: null,
};
