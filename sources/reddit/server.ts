// Reddit's adapter (netlify/lib/connectors/reddit-direct.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { redditAdapter } from "../../netlify/lib/connectors/reddit-direct";
import { redditRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: redditAdapter, capabilities: { plays: { recent: redditRecent } } });
