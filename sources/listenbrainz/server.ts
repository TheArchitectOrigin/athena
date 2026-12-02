// ListenBrainz's adapter (netlify/lib/connectors/listenbrainz-direct.ts).
// Its plays: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { listenbrainzAdapter } from "../../netlify/lib/connectors/listenbrainz-direct";
import { listenbrainzRecent } from "../../netlify/lib/connectors/media-recent";
import { listenbrainzBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: listenbrainzAdapter, capabilities: { plays: { recent: listenbrainzRecent, backfill: listenbrainzBackfill } } });
