// Strava's adapter (netlify/lib/connectors/strava-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { stravaAdapter } from "../../netlify/lib/connectors/strava-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: stravaAdapter });
