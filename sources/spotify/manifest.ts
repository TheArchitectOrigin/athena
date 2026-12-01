// Spotify: what the owner plays, saves and puts in playlists, signed in with their own Spotify app (netlify/lib/connectors/spotify-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { SPOTIFY_API_URL, SPOTIFY_SCOPE } from "../../lib/presets/api-b";

export default defineSource({
  id: "spotify",
  label: "Spotify",
  tagline: "What you play, save and put in playlists",
  icon: "music",
  category: "entertainment",
  order: 550,
  regions: "*",
  hosts: ["api.spotify.com", "accounts.spotify.com"],
  url: SPOTIFY_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["listened"] } },
  panels: ["playlists"],
  loadsHistory: true,
  scope: SPOTIFY_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Spotify",
  clientIdHint: "Client ID",
  readTools: ["recently_played", "saved_tracks", "saved_albums", "top_items", "list_playlists", "list_playlist_tracks"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Make a Spotify app once, free. Your account needs Premium. At developer.spotify.com/dashboard choose Create app, name it Athena, paste the redirect URI above and tick Web API. Copy the Client ID, and the Client secret from Settings. Spotify keeps only your last 50 plays, so set your Life log to run every few hours.",
});
