// Last.fm's hourly check: every play, read again from yesterday (netlify/lib/connectors/media-recent.ts).
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { playsRecent } from "../../netlify/lib/connectors/media-recent";

export const lastfmRecent: RecentSync = { ...playsRecent("lastfm", "list_scrobbles", 200), withhold: ["top_artists"] };
