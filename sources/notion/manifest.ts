// Notion: its hosted MCP server. "Send to Notion" makes pages through it (netlify/lib/connectors/documents-port.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "notion",
  label: "Notion",
  tagline: "Search and read pages and databases",
  icon: "library",
  category: "docs",
  order: 60,
  regions: "*",
  hosts: [],
  url: "https://mcp.notion.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: ["documents"] }],
  capabilities: { documents: { needsParent: true } },
  scope: "",
  readTools: ["notion-search", "notion-fetch", "notion-get-users", "notion-get-self", "notion-get-comments", "notion-query-data-sources"],
  recipes: ["custom"],
  ask: { tools: ["notion-search", "notion-fetch"] },
  help: "Signs in with your Notion account and the pages you share with Athena.",
});
