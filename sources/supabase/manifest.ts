// Supabase: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "supabase",
  label: "Supabase",
  tagline: "Projects, tables and logs",
  icon: "graph",
  category: "engineering",
  order: 160,
  regions: "*",
  hosts: [],
  // ?read_only=true is Supabase's documented read-only mode: write tools are hidden
  // and SQL runs as a read-only Postgres user.
  url: "https://mcp.supabase.com/mcp?read_only=true",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "search_docs",
    "list_organizations",
    "get_organization",
    "list_projects",
    "get_project",
    "list_tables",
    "list_extensions",
    "list_migrations",
    "query_logs",
    "get_advisors",
    "list_edge_functions",
    "get_edge_function",
    "list_branches",
  ],
  recipes: ["custom"],
  help: "Signs in with your Supabase account. Pick the organisation your project is in. Athena connects in Supabase's read-only mode.",
});
