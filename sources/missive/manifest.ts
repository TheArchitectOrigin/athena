// Missive: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

// Tool names unpublished: empty allowlist.
export default defineSource({
  id: "missive",
  label: "Missive",
  tagline: "Shared inbox and team chat",
  icon: "inbox",
  category: "chat",
  order: 330,
  regions: "*",
  hosts: [],
  url: "https://mcp.missiveapp.com",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "conversations:read contacts:read organizations:read calendars:read",
  readTools: [],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Missive account, read-only. Missive doesn't publish its tool list, so after you connect, go to What Athena can read and turn on the tools that only read.",
});
