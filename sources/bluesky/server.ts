// Bluesky's adapter (netlify/lib/connectors/bluesky-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { blueskyAdapter } from "../../netlify/lib/connectors/bluesky-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: blueskyAdapter });
