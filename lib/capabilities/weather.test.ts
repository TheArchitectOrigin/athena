// Run: npx tsx --test lib/capabilities/weather.test.ts
// Units, and which weather source answers for a place: one that covers it, the owner's country's first, then a
// regional one, then a global one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mph, pickWeather, type WeatherImplementation, type WeatherOffer } from "./weather";

test("wind is stored in m/s and shown in mph where the region uses them", () => {
  assert.equal(Math.round(mph(8)), 18);
});

const answers: WeatherImplementation = { covers: () => true, past: async () => new Map(), hours: async () => null, days: async () => null };
const offer = (id: string, regions: WeatherOffer["regions"], order: number, covers: WeatherImplementation["covers"] = () => true): WeatherOffer => ({
  id,
  source: id.replace(/-/g, "_"),
  label: id,
  regions,
  order,
  capability: { name: id, days: 7 },
  implementation: { ...answers, covers },
  key: null,
});

test("a regional weather source answers where it covers the place; a global one everywhere else", () => {
  const global = offer("sky-anywhere", "*", 30_000);
  const local = offer("city-weather", ["NL"], 900, (p) => p.lat > 52 && p.lat < 53);
  assert.equal(pickWeather([global, local], { lat: 52.37, lng: 4.89 }, "GB")?.id, "city-weather");
  assert.equal(pickWeather([global, local], { lat: 51.5, lng: -0.12 }, "NL")?.id, "sky-anywhere");
  assert.equal(pickWeather([local], { lat: 51.5, lng: -0.12 }, "NL"), undefined);
  // Two that cover the place: the owner's country's first.
  const other = offer("other-weather", ["BE"], 100, () => true);
  assert.equal(pickWeather([other, local], { lat: 52.37, lng: 4.89 }, "NL")?.id, "city-weather");
});
