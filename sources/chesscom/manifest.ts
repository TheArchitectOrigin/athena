// Chess.com: the owner's games and rating, from a public profile (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { GAMES } from "../_shared/copy";

/** Hosts a profile address may be on. */
export const CHESSCOM_HOSTS = ["www.chess.com", "chess.com"];

export default defineSource({
  id: "chesscom",
  label: "Chess.com",
  tagline: "Your games and rating",
  icon: "game",
  category: "entertainment",
  order: 720,
  regions: "*",
  hosts: ["api.chess.com"],
  lifeLog: { rule: "Chess (Lichess, Chess.com)", noteHosts: /(^|\.)chess\.com$/ },
  url: "",
  urlHint: "Your Chess.com username",
  address: { section: "Your Chess.com", label: "Username", missing: "Add your Chess.com username.", text: true },
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["chess"], whole: true, metrics: ["chess_games_day"] } },
  scope: "",
  readTools: ["list_games"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_games"], kind: "game", item: () => "game" },
  glance: { tools: ["list_games"] },
  activity: "your chess games",
  help: "Your games are public on Chess.com, so Athena only needs your username.",
  saves: GAMES,
});
