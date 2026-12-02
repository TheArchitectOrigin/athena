// Run: npx tsx --test lib/capabilities/weather.test.ts
// Open-Meteo, built in, against the weather contract kit on made-up answers; and a registered source picked over it
// only where it covers the place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { weatherContract } from "./weather.test-kit";
import { mph, OPEN_METEO, OPEN_METEO_OFFER, pickWeather, type WeatherOffer } from "./weather";

const hours = Array.from({ length: 24 }, (_, h) => `2026-11-12T${String(h).padStart(2, "0")}:00`);

weatherContract("Open-Meteo", {
  implementation: OPEN_METEO,
  hosts: ["archive-api.open-meteo.com", "api.open-meteo.com", "geocoding-api.open-meteo.com"],
  spot: { lat: 51.5, lng: -0.12 },
  answer: (url) => {
    if (url.searchParams.get("hourly")) return { hourly: { time: hours, temperature_2m: hours.map(() => 9), precipitation: hours.map(() => 0.1), precipitation_probability: hours.map(() => 20), wind_speed_10m: hours.map(() => 4.2) } };
    if (url.hostname.startsWith("archive"))
      return { daily: { time: ["2026-10-01", "2026-10-02"], temperature_2m_max: [15.1, 14], temperature_2m_mean: [11, 10.5], weather_code: [3, 61], precipitation_sum: [0, 4.2] } };
    return {
      daily: {
        time: ["2026-11-10", "2026-11-12", "2026-11-13"],
        temperature_2m_max: [10, 11.4, 9.6],
        temperature_2m_min: [5, 6.2, 4],
        temperature_2m_mean: [7, 8, 7],
        weather_code: [2, 61, 3],
        precipitation_sum: [0, 4.26, 0],
        precipitation_probability_max: [5, 85, 10],
        wind_speed_10m_max: [3, 8, 4.1],
      },
    };
  },
  past: {
    dates: ["2026-10-01", "2026-11-10"],
    today: "2026-11-12",
    expect: { "2026-10-01": { high: 15.1, code: 3, wet: 0, mean: 11 }, "2026-11-10": { high: 10, code: 2, wet: 0, mean: 7 } },
  },
  hours: { date: "2026-11-12", count: 16 },
  days: { from: "2026-11-12", to: "2026-11-13", count: 3 },
});

test("wind is stored in m/s and shown in mph where the region uses them", () => {
  assert.equal(Math.round(mph(8)), 18);
});

test("a registered weather source answers where it covers the place; Open-Meteo everywhere else", () => {
  const local: WeatherOffer = { ...OPEN_METEO_OFFER, id: "city-weather", source: "city_weather", label: "City weather", regions: ["NL"], order: 900, implementation: { ...OPEN_METEO, covers: (p) => p.lat > 52 && p.lat < 53 }, key: "k" };
  assert.equal(pickWeather([local], { lat: 52.37, lng: 4.89 }, "GB").id, "city-weather");
  assert.equal(pickWeather([local], { lat: 51.5, lng: -0.12 }, "NL").id, "open-meteo");
  assert.equal(pickWeather([], { lat: 52.37, lng: 4.89 }, "NL").id, "open-meteo");
});
