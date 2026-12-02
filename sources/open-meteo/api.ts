// Open-Meteo's forecast, archive and geocoding APIs (the weather capability, lib/capabilities/weather.ts, and place
// search for towns, lib/capabilities/geocode.ts). No key.
// What leaves Athena: coordinates rounded to two decimals (about 1 km) and dates, or a town's name.
import { daysBetween, WAKING_HOURS, weatherWords, type DayWeather, type ForecastDay, type ForecastHour, type WeatherImplementation } from "../../lib/capabilities/weather";
import type { Spot } from "../../lib/capabilities/transit";
import { GeocodeBusy, isGeoHit, type GeoHit } from "../../lib/capabilities/geocode";


export const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
export const RECENT_URL = "https://api.open-meteo.com/v1/forecast";
export const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
/** Days newer than this many days ago are asked of the forecast API's recent past. */
export const ARCHIVE_LAG_DAYS = 6;
/** Open-Meteo forecasts this many days ahead, today included. */
export const FORECAST_DAYS = 16;

const round2 = (n: number) => Math.round(n * 100) / 100;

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
};

/** Towns and cities by name (GeoNames, not street addresses). Only the name is sent. Throws GeocodeBusy when it can't answer. */
export async function searchTowns(name: string, f: typeof fetch, limit = 1): Promise<GeoHit[]> {
  const clean = name.replace(/[^\p{L}\p{N} ,.'-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (clean.length < 2) return [];
  const url = new URL(GEOCODE_URL);
  url.search = new URLSearchParams({ name: clean, count: String(Math.max(1, Math.min(limit, 10))), language: "en", format: "json" }).toString();
  const body = (await getJson(url, f, 10_000)) as { results?: Array<{ latitude?: unknown; longitude?: unknown; name?: unknown; country?: unknown }> } | null;
  if (!body) throw new GeocodeBusy("unreachable");
  return (body.results ?? []).flatMap((r) => {
    const hit = { lat: Number(r.latitude), lng: Number(r.longitude), label: [r.name, r.country].filter((x): x is string => typeof x === "string" && !!x).join(", ").slice(0, 120) };
    return typeof r.latitude === "number" && typeof r.longitude === "number" && typeof r.name === "string" && isGeoHit(hit) ? [hit] : [];
  });
}
