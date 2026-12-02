// History on connect: Liked Songs, saved albums and playlists (netlify/lib/connectors/backfill-tools.ts).
import type { BackfillStream, HistoryBackfill } from "../../netlify/lib/connectors/backfill";
import { toolStream, type Mapped, type ToolSpec } from "../../netlify/lib/connectors/backfill-tools";
import { clean, str, type Row } from "../../netlify/lib/connectors/activity-recent";

/** A song saved to Liked Songs, or an album saved, as a saved entry on the day it was saved. */
export function spotifySavedRows(kind: "tracks" | "albums") {
  return (rows: Row[]): Mapped => ({
    entries: rows.flatMap((r) => {
      const date = str(r.saved_date);
      const title = kind === "tracks" ? str(r.track) : str(r.album);
      const link = str(r.link);
      if (!date || !title || !link) return [];
      const id = link.split("/").pop()!.split("?")[0];
      return [{ date, entry: clean({ kind: "saved", source: "spotify", external_id: `saved:${kind}:${id}`, title, subtitle: str(r.artist), url: link, group: str(r.artist), note: kind === "tracks" ? "liked song" : "saved album" }) }];
    }),
  });
}

const SPOTIFY_SAVES: ToolSpec[] = [
  { tool: "saved_tracks", args: { limit: 50 }, list: "items", map: spotifySavedRows("tracks") },
  { tool: "saved_albums", args: { limit: 50 }, list: "items", map: spotifySavedRows("albums") },
];

/**
 * Spotify: liked songs and saved albums, then the playlists for Music
 * (sources/spotify/playlists.ts). Playlists are Athena's own read for Music, like the
 * daily sync, so that stream stands for no tool of "What Athena can read".
 */
export const spotifyBackfill: HistoryBackfill = {
  tools: SPOTIFY_SAVES.map((s) => s.tool),
  async open(connector, secrets, ctx) {
    const { directFor } = await import("../../netlify/lib/connectors/direct");
    const account = await directFor(connector)!.open(connector, secrets);
    const playlists: BackfillStream = {
      id: "playlists",
      tools: [],
      async page() {
        const { readSpotifyPlaylists } = await import("./playlists");
        await readSpotifyPlaylists((name, args) => account.call(name, args), new Date());
        return { entries: [], read: 0 };
      },
    };
    return [...SPOTIFY_SAVES.map((s) => toolStream(account, s, ctx.tz)), playlists];
  },
};
