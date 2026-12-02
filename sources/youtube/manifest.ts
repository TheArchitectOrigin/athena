// YouTube: likes, playlists and subscriptions, signed in with the owner's Google client (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { googleClientGuide } from "../_shared/google/setup";
import { youtube } from "./player";

export const YOUTUBE_READ_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

export default defineSource({
  id: "youtube",
  label: "YouTube",
  tagline: "Likes, playlists and subscriptions",
  icon: "play",
  category: "entertainment",
  order: 510,
  regions: "*",
  hosts: ["www.googleapis.com", "oauth2.googleapis.com", "i.ytimg.com"],
  lifeLog: { step: { order: 40, text: "YouTube: list_liked_videos, list_subscriptions, and list_playlist_videos for playlists from list_playlists that may have had videos added that day: all saved (subtitle = the channel). YouTube gives no watch history: a liked video is saved, never watched. Watch history comes from the owner's Google Takeout import, which writes its own watched and listened entries; never write those yourself." }, rule: "YouTube", noteHosts: /(^|\.)youtube\.com$|^youtu\.be$/ },
  url: "https://www.googleapis.com/youtube/v3",
  auth: "oauth",
  connections: [
    { id: "oauth", auth: "oauth", via: "direct", provides: ["plays", "library"] },
    // Watch history from a Google Takeout file, for one of these accounts (./importer.ts).
    { id: "file", auth: "oauth", via: "import", provides: ["plays"] },
  ],
  capabilities: { plays: { kinds: ["saved", "watched", "listened"], whole: true, metrics: ["videos_saved_day"], writes: { youtube_music: "YouTube Music" } }, library: { kinds: ["video"] } },
  panels: ["watch-history"],
  loadsHistory: true,
  scope: YOUTUBE_READ_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: ["list_liked_videos", "list_playlists", "list_playlist_videos", "list_subscriptions"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_liked_videos", "list_playlists", "list_playlist_videos", "list_subscriptions"], kind: "video", item: (_o, link) => (/youtube\.com\/watch\?/.test(link) ? "video" : null) },
  glance: { tools: ["list_liked_videos", "list_subscriptions"] },
  importer: { format: "youtube", attach: "account", accepts: { ext: ["zip", "json", "html"], mime: ["application/zip", "application/json", "text/html"] } },
  help: "Use the Google client you made for Gmail, if you have one. In that Google Cloud project, turn on the YouTube Data API v3, add the address above to the client, then paste its ID and secret. YouTube doesn't share your watch history with apps, so Athena sees the videos you like, your playlists and your subscriptions.",
  app: { clientGuide: googleClientGuide({ name: "YouTube Data API v3", id: "youtube.googleapis.com" }) },
  embeds: [{ provider: "youtube", name: "YouTube", kind: "video", mark: "#e5322d", frames: ["https://www.youtube-nocookie.com"], read: youtube }],
});
