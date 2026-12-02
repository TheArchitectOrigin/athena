// Otter: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

// Tool names unpublished: empty allowlist, the owner picks after connecting.
export default defineSource({
  id: "otter",
  label: "Otter",
  tagline: "Meeting notes and transcripts",
  icon: "mic",
  category: "meetings",
  order: 280,
  regions: "*",
  hosts: [],
  url: "https://mcp.otter.ai/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "profile:read conversations:read",
  readTools: [],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Otter account, read-only. Otter doesn't publish its tool list, so after you connect, go to What Athena can read and turn on the tools that only read.",
});
