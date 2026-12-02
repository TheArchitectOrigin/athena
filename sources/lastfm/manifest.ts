// Last.fm: every song the owner has scrobbled, read with their own API key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

/** Hosts a profile address may be on. */
export const LASTFM_HOSTS = ["www.last.fm", "last.fm", "m.last.fm"];

export default defineSource({
  id: "lastfm",
  label: "Last.fm",
  tagline: "Every song you've scrobbled",
  icon: "music",
  category: "entertainment",
  order: 560,
  regions: "*",
  hosts: ["ws.audioscrobbler.com"],
  lifeLog: { rule: "Music (Spotify, Last.fm)", noteHosts: /(^|\.)last\.fm$/ },
  url: "",
  urlHint: "https://www.last.fm/user/yourname",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["listened"], whole: true, music: 1, metrics: ["tracks_played_day"] } },
  loadsHistory: true,
  scope: "",
  readTools: ["list_scrobbles", "top_artists"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_scrobbles", "top_artists"], kind: "track", item: (o) => (o.track ? "track" : o.album ? "album" : o.artist ? "artist" : null) },
  help: "Put your profile address in URL. For Token, open last.fm/api/account/create, name the app Athena and copy the API key. If Hide recent listening is on in Last.fm's privacy settings, Athena can't see what you play.",
  app: { keyGuide: { steps: [{ title: "Make a Last.fm API key", sub: "Name the app Athena and copy the API key.", open: "https://www.last.fm/api/account/create" }] } },
});
