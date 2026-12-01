// Last.fm's adapter (netlify/lib/connectors/lastfm-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { lastfmAdapter } from "../../netlify/lib/connectors/lastfm-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: lastfmAdapter });
