// Fathom: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "fathom",
  label: "Fathom",
  tagline: "Call recordings and summaries",
  icon: "play",
  category: "meetings",
  order: 290,
  regions: "*",
  hosts: [],
  url: "https://api.fathom.ai/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Fathom account. Fathom doesn't publish its tool list, so after you connect, go to What Athena can read and turn on the tools that only read.",
});
