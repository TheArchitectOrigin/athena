// Reddit's adapter (sources/reddit/adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { redditAdapter } from "./adapter";
import { redditRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: redditAdapter, capabilities: { plays: { recent: redditRecent } } });
