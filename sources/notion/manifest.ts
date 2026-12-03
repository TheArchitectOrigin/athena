// Notion: its hosted MCP server. "Send to Notion" makes pages through it (`documents` in server.ts). Its "Markdown &
// CSV" export imports as notes, with no account needed (./importer.ts).
import { defineSource } from "#lib/sources/types";
import type { DocumentsInfo } from "#lib/capabilities/documents";
import { NOTION_WRITE_TOOLS } from "./tools";
import { isNotionUrl, notionPreview } from "./preview";

export default defineSource({
  id: "notion",
  label: "Notion",
  tagline: "Pages and databases",
  icon: "library",
  category: "docs",
  order: 60,
  regions: "*",
  hosts: [],
  privateHosts: ["notion.so", "notion.site"],
  url: "https://mcp.notion.com/mcp",
  auth: "oauth",
  // A notion.so or *.notion.site link, read through notion-fetch, so a private page gets its real title.
  linkPreview: { tool: "notion-fetch", matches: isNotionUrl, read: notionPreview },
  connections: [
    { id: "oauth", auth: "oauth", via: "mcp", provides: ["documents"] },
    { id: "file", auth: "none", via: "import", provides: ["notes"] },
  ],
  capabilities: {
    documents: {
      noun: "page",
      needsParent: true,
      openIn: "Open in Notion",
      where: "under {parent}",
      undone: "Moved to Removed by Athena in Notion",
      undoneToast: "Moved to Removed by Athena in Notion",
      setup: "Set “Let Athena create pages” to Ask me first or Allow for Notion in Sources",
      link: "https://www.notion.so/{id}",
      writeTools: NOTION_WRITE_TOOLS,
    } satisfies DocumentsInfo,
    notes: {},
  },
  importer: {
    format: "notion",
    accepts: { ext: ["zip", "md"], mime: ["application/zip", "text/markdown"] },
    card: { name: "Notion export", tagline: "Pages and databases, as notes", aliases: "notes pages wiki workspace markdown export second brain", unit: ["note", "notes"], order: 110, home: "docs" },
  },
  scope: "",
  readTools: ["notion-search", "notion-fetch", "notion-get-users", "notion-get-self", "notion-get-comments", "notion-query-data-sources"],
  recipes: ["custom"],
  ask: { tools: ["notion-search", "notion-fetch"] },
  help: "Signs in with your Notion account and the pages you share with Athena.",
});
