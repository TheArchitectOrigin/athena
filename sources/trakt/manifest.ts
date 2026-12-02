// Trakt: what the owner watches, rates and saves, signed in with their own Trakt app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "trakt",
  label: "Trakt",
  tagline: "What you watch, rate and save",
  icon: "tv",
  category: "entertainment",
  order: 500,
  regions: "*",
  hosts: ["api.trakt.tv"],
  lifeLog: { step: { order: 10, text: "Trakt: list_history (episodes and films watched), list_ratings, list_watchlist (added that day) and list_in_progress (started, not finished). An episode is title = the show, subtitle = \"S2E3 · Who Is Alive?\", group = the show; a film is its title with subtitle = its year. A rating goes on the watched entry (\"8/10\"). Watchlist additions are saved. Started but not finished is a watched entry with note \"started, paused at 40%\"." }, rule: "Trakt", noteHosts: /(^|\.)trakt\.tv$/ },
  url: "https://api.trakt.tv",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched", "saved"], whole: true, metrics: ["episodes_watched_day", "films_watched_day"] }, library: { kinds: ["film", "tv"], outOf: 10, watchlist: "Trakt watchlist", links: { hosts: ["trakt.tv"], key: (p) => ((p[0] === "movies" || p[0] === "shows") && p[1] ? `trakt:${p[0]}:${p[1].toLowerCase()}` : undefined), title: (url) => url.replace(/^(https:\/\/trakt\.tv\/shows\/[^/]+)\/.*$/i, "$1") } } },
  loadsHistory: true,
  // Trakt has no scopes: read-only is Athena's own rule (GETs only).
  scope: "",
  needsOwnClient: true,
  ownClientLabel: "Trakt",
  noClientSecret: true,
  clientIdHint: "From your Trakt app",
  readTools: ["list_history", "list_watchlist", "list_ratings", "list_in_progress"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_history", "list_in_progress", "list_ratings", "list_watchlist"], kind: "episode", item: (o) => (o.kind === "episode" ? "episode" : o.kind === "film" ? "film" : o.kind === "show" || o.kind === "season" ? "show" : null) },
  glance: { tools: ["list_history", "list_ratings", "list_watchlist", "list_in_progress"] },
  help: "Make a free Trakt app for Athena once. At trakt.tv/oauth/applications, choose New application, name it Athena, paste the address above under Redirect URI, and save. Then copy its Client ID into the box above. Athena signs in with PKCE, so it never needs the Client Secret. Athena reads what you watched, your watchlist and your ratings, and never changes anything.",
  app: { clientGuide: { minutes: 2, steps: [{ title: "Make a Trakt app", sub: "Name it Athena and paste this under Redirect URI.", open: "https://trakt.tv/oauth/applications/new", copy: "redirect" }, { title: "Paste its Client ID", sub: "Trakt signs in with PKCE, so you can leave the Client Secret.", fields: "id" }] } },
});
