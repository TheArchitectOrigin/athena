// Mastodon's adapter (netlify/lib/connectors/mastodon-direct.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { mastodonAdapter } from "../../netlify/lib/connectors/mastodon-direct";
import { mastodonRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: mastodonAdapter, capabilities: { plays: { recent: mastodonRecent } } });
