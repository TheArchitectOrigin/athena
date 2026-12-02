// Spotify: what the owner plays, saves and puts in playlists, signed in with their own Spotify app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { spotify } from "./player";

export const SPOTIFY_API_URL = "https://api.spotify.com/v1";
export const SPOTIFY_SCOPE = "user-read-recently-played user-library-read user-top-read playlist-read-private playlist-read-collaborative";

export default defineSource({
  id: "spotify",
  label: "Spotify",
  tagline: "What you play, save and put in playlists",
  icon: "music",
  category: "entertainment",
  order: 550,
  regions: "*",
  hosts: ["api.spotify.com", "accounts.spotify.com", "open.spotify.com"],
  lifeLog: { step: { order: 90, text: "Music (Spotify, Last.fm): tracks played, folded by album or artist: one listened entry per album or artist session (title = the album, or the artist when tracks came from many albums; subtitle = the artist; count = tracks; minutes = the time when the source gives durations; note \"the whole album\" when it was played through; group = the artist; hours = plays in each local hour 0-23 from each play's time, 24 numbers). Last.fm: list_scrobbles with date for each day, paging until next_cursor is gone. Spotify: recently_played keeps only the last 50 plays, so call it every run. When both are connected, write from Last.fm (Spotify usually scrobbles to it) and never add the two together." }, rule: "Music (Spotify, Last.fm)", noteHosts: /(^|\.)spotify\.com$/ },
  url: SPOTIFY_API_URL,
  auth: "oauth",
  connections: [
    { id: "oauth", auth: "oauth", via: "direct", provides: ["plays"] },
    // The extended streaming history from a file: no account (./importer.ts).
    { id: "file", auth: "none", via: "import", provides: ["plays"] },
  ],
  capabilities: { plays: { kinds: ["listened", "saved"], whole: true, music: 3, yieldsTo: ["lastfm"], metrics: ["tracks_played_day"] } },
  panels: ["playlists"],
  loadsHistory: true,
  scope: SPOTIFY_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Spotify",
  clientIdHint: "Client ID",
  readTools: ["recently_played", "saved_tracks", "saved_albums", "top_items", "list_playlists", "list_playlist_tracks"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["recently_played", "saved_tracks", "saved_albums", "top_items"], kind: "track", item: (o) => (o.track ? "track" : o.album ? "album" : o.artist ? "artist" : null) },
  importer: {
    format: "spotify_history",
    accepts: { ext: ["zip", "json"], mime: ["application/zip", "application/json"] },
    card: {
      name: "Spotify streaming history",
      tagline: "Every song you've streamed, with times, from your Spotify data",
      aliases: "spotify music listening songs artists albums extended streaming history privacy",
      unit: ["play", "plays"],
      order: 80,
      sample: "Six weeks of plays with their times, with a sample file",
    },
  },
  help: "Make a Spotify app once, free. Your account needs Premium. At developer.spotify.com/dashboard choose Create app, name it Athena, paste the redirect URI above and tick Web API. Copy the Client ID, and the Client secret from Settings. Spotify keeps only your last 50 plays, so set your Life log to run every few hours.",
  app: { clientGuide: { minutes: 2, steps: [{ title: "Make a Spotify app", sub: "Name it Athena, paste this as the redirect URI and tick Web API.", open: "https://developer.spotify.com/dashboard/create", copy: "redirect" }, { title: "Paste the Client ID and Client secret", sub: "Both are under the app's Settings.", fields: "both" }], heads_up: "Spotify only lets apps in for Premium accounts." } },
  embeds: [{ provider: "spotify", name: "Spotify", kind: "audio", mark: "#1db954", frames: ["https://open.spotify.com"], read: spotify }],
});
