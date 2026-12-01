// Trakt: what the owner watches, rates and saves, signed in with their own Trakt app (netlify/lib/connectors/trakt-direct.ts).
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
  url: "https://api.trakt.tv",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: {}, library: {} },
  loadsHistory: true,
  // Trakt has no scopes: read-only is Athena's own rule (GETs only).
  scope: "",
  needsOwnClient: true,
  ownClientLabel: "Trakt",
  noClientSecret: true,
  clientIdHint: "From your Trakt app",
  readTools: ["list_history", "list_watchlist", "list_ratings", "list_in_progress"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Make a free Trakt app for Athena once. At trakt.tv/oauth/applications, choose New application, name it Athena, paste the address above under Redirect URI, and save. Then copy its Client ID into the box above. Athena signs in with PKCE, so it never needs the Client Secret. Athena reads what you watched, your watchlist and your ratings, and never changes anything.",
});
