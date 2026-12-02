// ListenBrainz's adapter (sources/listenbrainz/adapter.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { listenbrainzAdapter } from "./adapter";
import { listenbrainzRecent } from "../../netlify/lib/connectors/media-recent";
import { listenbrainzBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: listenbrainzAdapter, capabilities: { plays: { recent: listenbrainzRecent, backfill: listenbrainzBackfill } } });
