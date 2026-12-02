// Airtable: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "airtable",
  label: "Airtable",
  tagline: "Tables and records",
  icon: "graph",
  category: "docs",
  order: 360,
  regions: "*",
  hosts: [],
  privateHosts: ["airtable.com"],
  url: "https://mcp.airtable.com/mcp",
  auth: "oauth",
  altAuth: ["token"],
  connections: [
    { id: "oauth", auth: "oauth", via: "mcp", provides: [] },
    { id: "token", auth: "token", via: "mcp", provides: [] },
  ],
  capabilities: {},
  scope: "data.records:read schema.bases:read data.recordComments:read workspacesAndBases:read",
  readTools: [
    "list_workspaces",
    "list_bases",
    "search_bases",
    "list_tables_for_base",
    "get_table_schema",
    "list_views_for_table",
    "list_records_for_table",
    "search_records",
    "display_records_for_table",
    "list_pages_for_base",
    "list_records_for_page",
    "get_record_for_page",
  ],
  recipes: ["custom"],
  help: "Signs in with your Airtable account, read-only. Or paste a personal access token with read scopes.",
});
