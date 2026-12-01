// Reddit's adapter (netlify/lib/connectors/reddit-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { redditAdapter } from "../../netlify/lib/connectors/reddit-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: redditAdapter });
