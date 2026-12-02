// Lichess: the owner's games and rating, from a public profile (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { GAMES } from "../../lib/presets/media-travel";

export default defineSource({
  id: "lichess",
  label: "Lichess",
  tagline: "Your games and rating",
  icon: "game",
  category: "entertainment",
  order: 710,
  regions: "*",
  hosts: ["lichess.org"],
  lifeLog: { rule: "Chess (Lichess, Chess.com)", noteHosts: /(^|\.)lichess\.org$/ },
  url: "",
  urlHint: "Your Lichess username",
  address: { section: "Your Lichess", label: "Username", missing: "Add your Lichess username.", text: true },
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["chess"], whole: true, metrics: ["chess_games_day"] } },
  scope: "",
  readTools: ["list_games"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_games"], kind: "game", item: () => "game" },
  glance: { tools: ["list_games"] },
  activity: "your chess games",
  help: "Your games are public on Lichess, so Athena only needs your username.",
  saves: GAMES,
});
