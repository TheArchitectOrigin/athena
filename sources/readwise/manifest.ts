// Readwise: what the owner highlights as they read, with their own access token (netlify/lib/connectors/readwise-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { READWISE_API_URL } from "../../lib/presets/reading-social";

export default defineSource({
  id: "readwise",
  label: "Readwise",
  tagline: "What you highlight as you read",
  icon: "bookmark",
  category: "entertainment",
  order: 650,
  regions: "*",
  hosts: ["readwise.io"],
  url: READWISE_API_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["highlight"] } },
  scope: "",
  readTools: ["list_highlights", "search_highlights"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Copy your access token at readwise.io/access_token and paste it here. Athena reads your highlights and notes from Kindle, Apple Books, Reader and the rest. Your days say which books you highlighted, never the highlights themselves.",
});
