// YouTube's adapter (netlify/lib/connectors/youtube-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { youtubeAdapter } from "../../netlify/lib/connectors/youtube-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: youtubeAdapter });
