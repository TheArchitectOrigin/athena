// ListenBrainz: every song the owner has listened to, from their public listens; no key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const LISTENBRAINZ_API_URL = "https://api.listenbrainz.org/1";
/** Hosts a ListenBrainz profile address may be on. */
export const LISTENBRAINZ_HOSTS = ["listenbrainz.org", "www.listenbrainz.org"];

export default defineSource({
  id: "listenbrainz",
  label: "ListenBrainz",
  tagline: "Every song you've listened to",
  icon: "music",
  category: "entertainment",
  order: 880,
  regions: "*",
  hosts: ["api.listenbrainz.org"],
  lifeLog: { step: { order: 110, text: "ListenBrainz: list_listens with date for each day, paging until next_cursor is gone; fold it like Last.fm. When Last.fm is connected too, most players send to both: write from Last.fm only." }, rule: "ListenBrainz", noteHosts: /(^|\.)(listen|music)brainz\.org$/ },
  aliases: ["scrobbles", "music history", "MusicBrainz"],
  url: "",
  urlHint: "Your ListenBrainz username",
  address: { section: "Your ListenBrainz", label: "Username", missing: "Add your ListenBrainz username.", text: true },
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["listened"], whole: true, music: 2, metrics: ["tracks_played_day"] } },
  loadsHistory: true,
  scope: "",
  readTools: ["list_listens"],
  recipes: ["life-log", "plays-watches", "custom"],
  saves: [{ title: "What you listened to", sub: "On your days, one line per album or artist" }],
  ask: { tools: ["list_listens"], kind: "track", item: (o) => (o.track ? "track" : null) },
  glance: { tools: ["list_listens"] },
  help: "Type your ListenBrainz username. Listens on ListenBrainz are public, so Athena needs no key: it reads the same list anyone can see on your profile. It never submits a listen.",
});
