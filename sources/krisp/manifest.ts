// Krisp: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "krisp",
  label: "Krisp",
  tagline: "Meeting transcripts and action items",
  icon: "mic",
  category: "meetings",
  order: 260,
  regions: "*",
  hosts: [],
  url: "https://mcp.krisp.ai/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "user::me::read user::meetings:metadata::read user::meetings:notes::read user::meetings:transcripts::read user::meetings::list user::activities::list",
  readTools: [
    "search_meetings",
    "search_meeting_content",
    "get_multiple_documents",
    "list_action_items",
    "list_folders",
    "get_folder",
    "list_tags",
    "list_upcoming_meetings",
    "list_activities",
    "get_user_preferences",
    "date_time",
  ],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Krisp account, read-only. Needs the Core plan or higher.",
});
