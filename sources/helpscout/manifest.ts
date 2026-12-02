// Help Scout: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

// Tool names unpublished: empty allowlist.
export default defineSource({
  id: "helpscout",
  label: "Help Scout",
  tagline: "Support conversations and customers",
  icon: "chat",
  category: "sales-support",
  order: 430,
  regions: "*",
  hosts: [],
  url: "https://mcp.helpscout.net/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Help Scout account, read-only. Help Scout doesn't publish its tool list, so after you connect, go to What Athena can read and turn on the tools that only read.",
});
