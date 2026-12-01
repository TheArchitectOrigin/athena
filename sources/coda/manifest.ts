// Coda: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "coda",
  label: "Coda",
  tagline: "Docs and tables",
  icon: "library",
  category: "docs",
  order: 370,
  regions: "*",
  hosts: [],
  url: "https://coda.io/apis/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: ["whoami", "search", "url_convert", "name_match", "document_outline", "schema_explain", "page_describe", "content_read", "table_rows_read", "table_columns_read", "control_read"],
  recipes: ["custom"],
  help: "Signs in with your Coda account. Coda has no read-only option, so Athena only turns on its reading tools.",
});
