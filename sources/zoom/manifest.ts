// Zoom: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "zoom",
  label: "Zoom",
  tagline: "Meeting summaries and recordings",
  icon: "film",
  category: "meetings",
  order: 220,
  regions: "*",
  hosts: [],
  privateHosts: ["zoom.us"],
  calls: ["zoom.us"],
  url: "https://mcp.zoom.us/mcp/zoom/streamable",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "meeting:read:search meeting:read:assets cloud_recording:read:list_user_recordings cloud_recording:read:content agentic_search:read:search",
  needsOwnClient: true,
  readTools: ["search_meetings", "get_meeting_assets", "search", "recordings_list", "get_recording_resource"],
  recipes: ["calendar-meetings", "custom"],
  help:
    "Zoom doesn't let apps register themselves, so you make one. In the Zoom App Marketplace, build a General app, add the redirect URI above, add the read scopes listed under Advanced, then paste its client ID and secret. Summaries need AI Companion turned on.",
});
