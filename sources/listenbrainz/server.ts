// ListenBrainz's adapter (./adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { listenbrainzAdapter } from "./adapter";
import { listenbrainzRecent } from "./recent";
import { listenbrainzBackfill } from "./backfill";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: listenbrainzAdapter, capabilities: { plays: { recent: listenbrainzRecent, backfill: listenbrainzBackfill } } });
