// Jellyfin's adapter (netlify/lib/connectors/jellyfin-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { jellyfinAdapter } from "../../netlify/lib/connectors/jellyfin-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: jellyfinAdapter });
