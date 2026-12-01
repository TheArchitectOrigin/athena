// ListenBrainz's adapter (netlify/lib/connectors/listenbrainz-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { listenbrainzAdapter } from "../../netlify/lib/connectors/listenbrainz-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: listenbrainzAdapter });
