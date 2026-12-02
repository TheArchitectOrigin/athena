// ListenBrainz's hourly check: every listen, read again from yesterday (netlify/lib/connectors/media-recent.ts).
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { playsRecent } from "../../netlify/lib/connectors/media-recent";

export const listenbrainzRecent: RecentSync = { ...playsRecent("listenbrainz", "list_listens", 100) };
