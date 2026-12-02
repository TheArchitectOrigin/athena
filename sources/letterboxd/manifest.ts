// Letterboxd: the owner's film diary and ratings, from their public diary feed (./adapter.ts).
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
  lifeLog: { step: { order: 20, text: "Letterboxd: list_diary (films logged, with rating and review). Its days are already the owner's. Rating as given (★★★★½); a short quote from the owner's own review as note; \"rewatch\" as note for a rewatch." }, rule: "Letterboxd", noteHosts: /(^|\.)letterboxd\.com$/ },
  url: "",
  urlHint: "https://letterboxd.com/you",
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched", "saved"], whole: true, metrics: ["episodes_watched_day", "films_watched_day"] }, library: { kinds: ["film"], links: { hosts: ["letterboxd.com"], key: (p) => (p.indexOf("film") >= 0 && p[p.indexOf("film") + 1] ? `letterboxd:film:${p[p.indexOf("film") + 1].toLowerCase()}` : undefined) } } },
  loadsHistory: true,
  scope: "",
  readTools: ["list_diary"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_diary"], kind: "film", item: () => "film" },
  // Letterboxd dates a film by day, not time: asked from the start of that day.
  glance: { tools: ["list_diary"], byDay: true },
  help: "Paste your profile link. Athena reads the films you log, with your ratings and reviews, from your public diary. No sign-in needed.",
});
