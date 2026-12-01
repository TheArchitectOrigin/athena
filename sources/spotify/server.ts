// Spotify's adapter (netlify/lib/connectors/spotify-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { spotifyAdapter } from "../../netlify/lib/connectors/spotify-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: spotifyAdapter });
