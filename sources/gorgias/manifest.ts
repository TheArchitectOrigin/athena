// Gorgias: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "gorgias",
  label: "Gorgias",
  tagline: "Support tickets and customers",
  icon: "chat",
  category: "sales-support",
  order: 420,
  regions: "*",
  hosts: [],
  url: "https://mcp.gorgias.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "openid email profile offline account:read users:read customers:read tickets:read macros:read statistics:read tags:read",
  readTools: ["list_tickets", "search_tickets", "get_ticket", "get_customer", "list_macros", "get_reporting_stats"],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Gorgias account, read-only. Type your Gorgias subdomain when asked.",
});
