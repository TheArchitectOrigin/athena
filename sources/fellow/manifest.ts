// Fellow: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "fellow",
  label: "Fellow",
  tagline: "Meeting notes and action items",
  icon: "checklist",
  category: "meetings",
  order: 250,
  regions: "*",
  hosts: [],
  url: "https://fellow.app/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "read_calendar read_meeting_content read_action_items read_channels",
  readTools: [
    "search_meetings",
    "display_meetings",
    "get_meeting_summary",
    "get_meeting_transcript",
    "get_meeting_participants",
    "get_action_items",
    "list_channels",
    "get_channel_details",
    "read_agenda",
    "search_agenda_templates",
    "get_agenda_template",
    "read_resource",
  ],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Fellow account, read-only. First turn on “Allow users to create MCP connections” in Fellow's admin settings.",
});
