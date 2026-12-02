// Run: npx tsx --test sources/open-meteo/open-meteo.test.ts
// Open-Meteo against the weather contract kit, on made-up answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { weatherContract } from "../../lib/capabilities/weather.test-kit";
import { geocodeContract, kitFetch } from "../../lib/capabilities/geocode.test-kit";
import { OPEN_METEO } from "./api";
import { GEOCODE } from "./server";
import manifest from "./manifest";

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

geocodeContract("Open-Meteo", {
  manifest,
  implementation: GEOCODE,
  answer: () => ({ results: [{ latitude: 38.72, longitude: -9.13, name: "Lisbon", country: "Portugal" }] }),
  search: { query: "Lisbon", expect: { lat: 38.72, lng: -9.13, label: "Lisbon, Portugal" } },
});

test("Open-Meteo: a town by name, cleaned, and only the name sent", async () => {
  const k = kitFetch(manifest.hosts, () => ({ results: [{ latitude: 38.72, longitude: -9.13, name: "Lisbon", country: "Portugal" }] }));
  await GEOCODE.search({ id: "open-meteo", values: {}, state: {}, note: async () => undefined }, "  Lisbon <b>", { fetch: k.f });
  assert.equal(k.urls[0].hostname, "geocoding-api.open-meteo.com");
  assert.deepEqual([...k.urls[0].searchParams.keys()].sort(), ["count", "format", "language", "name"]);
  assert.equal(k.urls[0].searchParams.get("name"), "Lisbon b");
  assert.deepEqual(await GEOCODE.search({ id: "open-meteo", values: {}, state: {}, note: async () => undefined }, "x", { fetch: k.f }), []);
});

