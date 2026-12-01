// Steam's adapter (netlify/lib/connectors/steam-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { steamAdapter } from "../../netlify/lib/connectors/steam-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: steamAdapter });
