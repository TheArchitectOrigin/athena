// Spotify's hourly check (netlify/lib/connectors/media-recent.ts).
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { opened, recentPlaysStream, recentToolStream } from "../../netlify/lib/connectors/media-recent";
import { spotifySavedRows } from "./backfill";

/** Spotify: plays, and Liked Songs and saved albums on the day saved (the history load's ids). Its top items and playlists are Music's, not the Life log's. */
export const spotifyRecent: RecentSync = {
  source: "spotify",
  tools: ["recently_played", "saved_tracks", "saved_albums"],
  withhold: ["top_items", "list_playlists", "list_playlist_tracks"],
  async open(connector, secrets, ctx) {
    const account = await opened(connector, secrets);
    return [
      recentPlaysStream(account, { tool: "recently_played", source: "spotify", limit: 50 }, ctx.tz),
      recentToolStream(account, { tool: "saved_tracks", args: { limit: 50 }, list: "items", map: spotifySavedRows("tracks") }, ctx.tz),
      recentToolStream(account, { tool: "saved_albums", args: { limit: 50 }, list: "items", map: spotifySavedRows("albums") }, ctx.tz),
    ];
  },
};
