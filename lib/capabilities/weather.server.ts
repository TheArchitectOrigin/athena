/**
 * The weather capability's server half: from here on a source whose connections provide `weather` must hand
 * defineServer a WeatherImplementation (lib/capabilities/weather.ts), and a source that doesn't provide it can't.
 * Open-Meteo is built in and isn't a source. Types only; the driver is lib/weather.ts.
 */
import type { WeatherImplementation } from "./weather";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    weather: WeatherImplementation;
  }
}

export type { WeatherImplementation };
