// Letterboxd: the owner's film diary and ratings, from their public diary feed (netlify/lib/connectors/feeds-letterboxd.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "letterboxd",
  label: "Letterboxd",
  tagline: "Your film diary and ratings",
  icon: "film",
  category: "entertainment",
  order: 520,
  regions: "*",
  hosts: ["letterboxd.com"],
  url: "",
  urlHint: "https://letterboxd.com/you",
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: {}, library: {} },
  loadsHistory: true,
  scope: "",
  readTools: ["list_diary"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Paste your profile link. Athena reads the films you log, with your ratings and reviews, from your public diary. No sign-in needed.",
});
