// Google Calendar: Google's REST API (netlify/lib/connectors/google-direct.ts), or Google's MCP server when the account is switched to it. Answering invites and adding or moving events go through the API only.
import { defineSource } from "../../lib/sources/types";
import { GOOGLE_API_URL } from "../_shared/google/api";

export default defineSource({
  id: "google-calendar",
  label: "Google Calendar",
  tagline: "Events, attendees and descriptions",
  icon: "calendar",
  category: "email-calendar",
  order: 10,
  regions: "*",
  hosts: ["www.googleapis.com", "oauth2.googleapis.com"],
  url: GOOGLE_API_URL["google-calendar"],
  auth: "oauth",
  connections: [
    { id: "oauth", auth: "oauth", via: "direct", provides: ["calendar", "calendar.rsvp", "calendar.write"] },
    { id: "mcp", auth: "oauth", via: "mcp", oauthRoute: "mcp", provides: ["calendar"] },
  ],
  capabilities: { calendar: {}, "calendar.rsvp": {}, "calendar.write": { freeBusy: true } },
  scope: "https://www.googleapis.com/auth/calendar.readonly",
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: ["list_events", "get_event", "search_events", "list_calendars"],
  recipes: ["calendar-meetings", "calendar-sync", "custom"],
  ask: { tools: ["search_events", "list_events", "get_event"], kind: "event" },
  help:
    "Google doesn't let apps register themselves, so Athena uses an OAuth client from your own Google Cloud project, the same one as for Gmail if you have it. In that project, turn on the Google Calendar API, add the redirect URI above to the client, and paste the client's ID and secret. Athena asks for read-only access.",
});
