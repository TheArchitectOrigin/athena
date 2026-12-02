// Google Calendar: Google's REST API (sources/_shared/google/adapter.ts), or Google's MCP server when the account is switched to it. Answering invites and adding or moving events go through the API only.
import { defineSource, linkParam } from "../../lib/sources/types";
import type { CalendarOptions, CalendarRsvpOptions, CalendarWriteOptions } from "../../lib/capabilities/calendar";
import { CALENDAR_WRITE_SCOPE, GOOGLE_API_URL } from "../_shared/google/api";
import { googleClientGuide } from "../_shared/google/setup";

export default defineSource({
  id: "google-calendar",
  label: "Google Calendar",
  tagline: "Events, attendees and descriptions",
  icon: "calendar",
  category: "email-calendar",
  order: 10,
  regions: "*",
  hosts: ["www.googleapis.com", "oauth2.googleapis.com"],
  privateHosts: ["calendar.google.com"],
  url: GOOGLE_API_URL["google-calendar"],
  auth: "oauth",
  // The event link's eid: base64url of "<event id> <calendar>".
  itemId: (url) => {
    const eid = linkParam(url, "eid");
    if (!eid) return null;
    try {
      return new TextDecoder().decode(Uint8Array.from(atob(eid.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))).split(" ")[0] || null;
    } catch {
      return null;
    }
  },
  connections: [
    { id: "oauth", auth: "oauth", via: "direct", provides: ["calendar", "calendar.rsvp", "calendar.write"] },
    { id: "mcp", auth: "oauth", via: "mcp", oauthRoute: "mcp", provides: ["calendar"] },
  ],
  capabilities: {
    calendar: { name: "Google Calendar", choiceStorage: "chosen-on", dayLink: "https://calendar.google.com/calendar/r/day/{date}" } satisfies CalendarOptions,
    "calendar.rsvp": { scope: CALENDAR_WRITE_SCOPE, canClearAnswer: true, sendsPendingOnEnable: false } satisfies CalendarRsvpOptions,
    "calendar.write": { freeBusy: true, scope: CALENDAR_WRITE_SCOPE } satisfies CalendarWriteOptions,
  },
  scope: "https://www.googleapis.com/auth/calendar.readonly",
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: ["list_events", "get_event", "search_events", "list_calendars"],
  recipes: ["calendar-meetings", "calendar-sync", "custom"],
  ask: { tools: ["search_events", "list_events", "get_event"], kind: "event" },
  help:
    "Google doesn't let apps register themselves, so Athena uses an OAuth client from your own Google Cloud project, the same one as for Gmail if you have it. In that project, turn on the Google Calendar API, add the redirect URI above to the client, and paste the client's ID and secret. Athena asks for read-only access.",
  app: { clientGuide: googleClientGuide({ name: "Google Calendar API", id: "calendar-json.googleapis.com" }), trigger: { label: "Calendar", kind: "event", when: "a calendar event is added", order: 2 } },
});
