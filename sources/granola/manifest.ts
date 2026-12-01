// Granola: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "granola",
  label: "Granola",
  tagline: "Meeting notes and transcripts",
  icon: "note",
  category: "meetings",
  order: 20,
  regions: "*",
  hosts: [],
  url: "https://mcp.granola.ai/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "list_meetings",
    "search_meetings",
    "get_meetings",
    "get_meeting_transcript",
    "search_transcripts",
    "list_meeting_folders",
    "query_granola_meetings",
  ],
  recipes: ["calendar-meetings", "custom"],
  ask: { tools: ["search_meetings", "get_meetings", "search_transcripts", "get_meeting_transcript", "list_meetings"], kind: "meeting" },
  help: "Meeting notes and transcripts. Signs in with your Granola account. If Granola has moved its MCP endpoint, paste the new URL from their docs.",
});
