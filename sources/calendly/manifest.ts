// Calendly: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "calendly",
  label: "Calendly",
  tagline: "Booked meetings and who's coming",
  icon: "calendar",
  category: "meetings",
  order: 310,
  regions: "*",
  hosts: [],
  privateHosts: ["calendly.com"],
  url: "https://mcp.calendly.com",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "meetings-list_events",
    "meetings-get_event",
    "meetings-list_event_invitees",
    "meetings-get_event_invitee",
    "event_types-list_event_types",
    "event_types-get_event_type",
    "users-get_current_user",
    "users-get_user",
    "notetaker-list_recaps",
    "notetaker-get_recap",
    "notetaker-get_recap_transcript",
  ],
  recipes: ["calendar-meetings", "custom"],
  help: "Signs in with your Calendly account. Calendly has no read-only option, so Athena only turns on its reading tools.",
});
