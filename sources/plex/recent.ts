// The hourly check: the server's watch history (netlify/lib/connectors/media-recent.ts).
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { datedRecent } from "../../netlify/lib/connectors/media-recent";
import { mediaServerRows } from "../_shared/media-server/rows";

export const plexRecent: RecentSync = { ...datedRecent("plex", "watch_history", "items", 100, mediaServerRows("plex")) };
