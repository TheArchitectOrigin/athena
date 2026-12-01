// Read AI: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "readai",
  label: "Read AI",
  tagline: "Meeting reports and transcripts",
  icon: "note",
  category: "meetings",
  order: 300,
  regions: "*",
  hosts: [],
  url: "https://api.read.ai/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Read AI account. Read AI doesn't publish its tool list, so after you connect, go to What Athena can read and turn on the tools that only read.",
});
