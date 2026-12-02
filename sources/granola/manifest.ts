// Granola: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MEETING_ID = new RegExp(`(?:meeting_id|document_id|\\bid)["']?\\s*[=:]\\s*["']?(${UUID})`, "gi");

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
  newSince: { tool: "list_meetings", param: "updated_after", args: { limit: 50, max_participants: 5 } },
  itemId: (url) => /\/d\/([0-9a-f-]{36})/i.exec(url.pathname)?.[1]?.toLowerCase() ?? null,
  // Meetings open at notes.granola.ai/d/<id>: the ids its results name (id="…", "id": "…", meeting_id).
  resultLinks: (text) => [...new Set([...text.matchAll(MEETING_ID)].map((m) => `https://notes.granola.ai/d/${m[1].toLowerCase()}`))],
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
