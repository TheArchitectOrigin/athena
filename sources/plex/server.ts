// Plex's adapter (netlify/lib/connectors/plex-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { plexAdapter } from "../../netlify/lib/connectors/plex-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: plexAdapter });
