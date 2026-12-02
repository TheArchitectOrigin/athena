/**
 * The weather capability: past days (DayWeather), today's hours (ForecastHour), the days ahead (ForecastDay) and,
 * optionally, finding a town by name. Units are SI: °C, mm, m/s. Display converts (lib/briefing-writer.ts, Ask's
 * weather tool).
 *
 * A source provides it by listing `weather` under capabilities in its manifest and implementing WeatherImplementation
 * in its server module. One with no key or account (Open-Meteo, sources/open-meteo/) has a "public" connection and
 * isn't in the "Add an account" directory. For each place Athena picks one that covers it (pickWeather): the owner's
 * country's first, then a regional one, then a global one. Caching and the public functions are in lib/weather.ts.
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
  /** A town by name. Optional: findTown (lib/weather.ts) asks the first source that has one. */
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

/** The weather source for a place: one that covers it (see pickOffer for the order), or undefined when none does. */
export function pickWeather(offers: readonly WeatherOffer[], spot: Spot, country: string | null): WeatherOffer | undefined {
  return pickOffer(offers, country, (o) => o.implementation.covers(spot));
}

/** A past day's weather is settled, and can be kept, once it's more than this many days old. */
export const SETTLED_DAYS = 6;

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
