// Mastodon's adapter (netlify/lib/connectors/mastodon-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { mastodonAdapter } from "../../netlify/lib/connectors/mastodon-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: mastodonAdapter });
