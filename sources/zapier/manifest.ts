// Zapier: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

// Zapier labels execute_zapier_read_action a read. Every
// other Zapier tool stays unknown or write.
export default defineSource({
  id: "zapier",
  label: "Zapier",
  tagline: "Read actions you set up in Zapier",
  icon: "loop",
  category: "automation",
  order: 440,
  regions: "*",
  hosts: [],
  url: "https://mcp.zapier.com/api/v1/connect",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: ["execute_zapier_read_action"],
  recipes: ["custom"],
  help: "Signs in with your Zapier account. Athena only uses the read actions you've added in Zapier MCP. Write actions stay off.",
});
