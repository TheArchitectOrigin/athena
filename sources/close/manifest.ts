// Close: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "close",
  label: "Close",
  tagline: "Leads, calls, emails and deals",
  icon: "briefcase",
  category: "sales-support",
  order: 400,
  regions: "*",
  hosts: [],
  url: "https://mcp.close.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "mcp.read offline_access",
  readTools: ["search", "fetch", "lead_search", "find_leads", "find_contacts", "find_opportunities", "activity_search", "fetch_email", "fetch_meeting_transcript", "org_info", "org_users"],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Close account, read-only. Pick your organisation when Close asks.",
});
