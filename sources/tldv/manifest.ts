// tl;dv: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "tldv",
  label: "tl;dv",
  tagline: "Meeting recordings and transcripts",
  icon: "play",
  category: "meetings",
  order: 240,
  regions: "*",
  hosts: [],
  url: "https://mcp.tldv.io/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: ["search-meetings", "get-meeting-transcript", "get-meeting-notes", "get-meeting-metadata", "get-user-profile"],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your tl;dv account. Needs the Pro plan or higher.",
});
