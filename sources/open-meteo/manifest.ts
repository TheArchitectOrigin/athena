// Open-Meteo: the weather, anywhere, and towns by name, with no key or account (./api.ts). A public source: not in
// "Add an account". Place search's backup: it finds a town when Nominatim is busy.
import { defineSource } from "../../lib/sources/types";
import type { WeatherCapability } from "../../lib/capabilities/weather";

export default defineSource({
  id: "open-meteo",
  label: "Open-Meteo",
  tagline: "The weather, anywhere, no key needed",
  icon: "cloud",
  category: "other",
  // After any other weather source that covers the place.
  order: 30_000,
  regions: "*",
  hosts: ["api.open-meteo.com", "archive-api.open-meteo.com", "geocoding-api.open-meteo.com"],
  account: false,
  url: "https://api.open-meteo.com",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["weather", "geocode"] }],
  // Forecasts 16 days ahead, today included (./api.ts FORECAST_DAYS).
  capabilities: { weather: { name: "Open-Meteo", days: 16 } satisfies WeatherCapability, geocode: { about: "Towns and cities only, not street addresses", backup: true } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena reads the weather from Open-Meteo, with no key or account. It sends only coordinates rounded to about 1 km and dates, or a town's name.",
});
