// Open-Meteo: the weather capability (./api.ts). No adapter: there's no account to read.
import { defineServer } from "../../netlify/lib/sources";
import { OPEN_METEO } from "./api";
import manifest from "./manifest";
import "../../lib/capabilities/weather.server";

export default defineServer(manifest, { capabilities: { weather: OPEN_METEO } });
