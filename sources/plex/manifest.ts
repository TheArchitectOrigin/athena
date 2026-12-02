// Plex: what the owner watches on their Plex server, found through plex.tv with their Plex token (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { REACHABLE, WATCHED } from "../_shared/copy";

/** Plex's directory of the owner's servers: the account's URL, since the server is found from it. */
export const PLEX_DIRECTORY_URL = "https://clients.plex.tv";

export default defineSource({
  id: "plex",
  label: "Plex",
  tagline: "What you watch on your server",
  icon: "tv",
  category: "entertainment",
  order: 690,
  regions: "*",
  // plex.tv's directory, then the owner's own server: any public host.
  hosts: ["clients.plex.tv", "*"],
  lifeLog: { step: { order: 30, text: "Plex, Jellyfin: watch_history with date for that day, paging until next_cursor is gone. Films by title, episodes with group = the show. Then athena_watch_read once per film (kind film, status done, external_id = id, url = link, source plex or jellyfin) and once per show (kind tv, status reading, external_id = show_id, url = show_link). When Trakt is connected too, Plex usually scrobbles there: write the Trakt entry only, never both." }, rule: "Plex, Jellyfin", noteHosts: /(^|\.)plex\.tv$/ },
  url: PLEX_DIRECTORY_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched"], whole: true, metrics: ["episodes_watched_day", "films_watched_day"] }, library: { kinds: ["film", "tv"], outOf: 10 } },
  loadsHistory: true,
  scope: "",
  readTools: ["watch_history"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["watch_history"], kind: "episode", item: (o) => (o.kind === "film" ? "film" : o.kind === "episode" ? "episode" : null) },
  glance: { tools: ["watch_history"] },
  help: `Paste your Plex key and Athena finds your server. ${REACHABLE}`,
  saves: WATCHED,
  setup: {
    minutes: 2,
    steps: [
      { title: "Open Plex in your browser", sub: "Sign in, then open any film or episode in your library.", open: "https://app.plex.tv/desktop" },
      { title: "Get Info, then View XML", sub: "From the ⋯ menu. A page of code opens in a new tab." },
      { title: "Copy that page's address", sub: "All of it, from the address bar. Athena finds your key in it." },
    ],
    paste: { title: "Paste the address here" },
    heads_up: `${REACHABLE} In Plex, Settings, then Remote Access should say Fully accessible outside your network.`,
  },
  // keyShape: the whole View XML address works too: Athena takes the token out of it.
  app: { keyShape: { test: /^(?:[A-Za-z0-9_-]{18,40}|https?:\/\/\S*[?&]X-Plex-Token=[A-Za-z0-9_-]{18,40}\S*)$/, hint: "It's the text after X-Plex-Token= in the address bar." } },
});
