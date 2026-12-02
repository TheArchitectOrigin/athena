// Raindrop.io: links the owner saves, read with a test token from their own Raindrop app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const RAINDROP_API_URL = "https://api.raindrop.io/rest/v1";

export default defineSource({
  id: "raindrop",
  label: "Raindrop.io",
  tagline: "Links you save to read or keep",
  icon: "bookmark",
  category: "entertainment",
  order: 890,
  regions: "*",
  hosts: ["api.raindrop.io"],
  lifeLog: { step: { order: 120, text: "Raindrop.io: list_bookmarks with date. One saved entry per link: title, subtitle = the site, url = the link, note = the collection; external_id = its id." }, rule: "Raindrop.io" },
  aliases: ["bookmarks", "read later", "links"],
  url: RAINDROP_API_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["saved"], whole: true } },
  loadsHistory: true,
  scope: "",
  readTools: ["list_bookmarks", "search_bookmarks"],
  recipes: ["life-log", "plays-watches", "custom"],
  saves: [{ title: "Links you saved", sub: "On your days, under Saved" }],
  setup: {
    minutes: 3,
    steps: [
      { title: "Open Raindrop's integrations", sub: "Sign in, then under For developers choose Create new app. Call it Athena.", open: "https://app.raindrop.io/settings/integrations" },
      { title: "Open the app and make a test token", sub: "Choose Create test token. It reaches only your own bookmarks." },
    ],
    paste: { title: "Paste the test token here", sub: "Athena only reads your bookmarks. It never adds, moves or deletes one." },
  },
  ask: { tools: ["search_bookmarks", "list_bookmarks"], kind: "page", item: () => "page" },
  glance: { tools: ["list_bookmarks"] },
  activity: "what you bookmarked",
  help: "Athena reads the links you save in Raindrop.io: title, site, collection, tags and when you saved it. Your days list what you saved; Ask can search it.",
});
