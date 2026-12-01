// YouTube: likes, playlists and subscriptions, signed in with the owner's Google client (netlify/lib/connectors/youtube-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { YOUTUBE_READ_SCOPE } from "../../lib/presets/api";

export default defineSource({
  id: "youtube",
  label: "YouTube",
  tagline: "Likes, playlists and subscriptions",
  icon: "play",
  category: "entertainment",
  order: 510,
  regions: "*",
  hosts: ["www.googleapis.com", "oauth2.googleapis.com"],
  url: "https://www.googleapis.com/youtube/v3",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: {}, library: {} },
  panels: ["watch-history"],
  loadsHistory: true,
  scope: YOUTUBE_READ_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: ["list_liked_videos", "list_playlists", "list_playlist_videos", "list_subscriptions"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Use the Google client you made for Gmail, if you have one. In that Google Cloud project, turn on the YouTube Data API v3, add the address above to the client, then paste its ID and secret. YouTube doesn't share your watch history with apps, so Athena sees the videos you like, your playlists and your subscriptions.",
});
