// Steam: what the owner played and for how long, read with their own API key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "steam",
  label: "Steam",
  tagline: "What you played, and for how long",
  icon: "game",
  category: "entertainment",
  order: 570,
  regions: "*",
  hosts: ["api.steampowered.com"],
  lifeLog: { rule: "Games (Steam)", noteHosts: /(^|\.)steam(community|powered)\.com$/ },
  url: "",
  urlHint: "https://steamcommunity.com/id/yourname",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["played"], whole: true, metrics: ["game_minutes_day"] } },
  scope: "",
  readTools: ["recently_played", "played_games"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["recently_played", "played_games"], kind: "game", item: () => "game" },
  activity: "the games you played",
  help: "Put your profile address in URL. For Token, get a key at steamcommunity.com/dev/apikey (any domain name works). Steam shows nothing for a private profile, even to your own key, so set Game details to Public in your Steam privacy settings.",
  app: { keyGuide: { steps: [{ title: "Get a Steam Web API key", sub: "Any domain name works.", open: "https://steamcommunity.com/dev/apikey" }] } },
});
