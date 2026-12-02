// Outlook Calendar: Microsoft Graph (sources/_shared/microsoft/adapter.ts).
import { defineSource, linkParam } from "../../lib/sources/types";
import type { CalendarOptions, CalendarRsvpOptions, CalendarWriteOptions } from "../../lib/capabilities/calendar";
import { CLIENT_ID_HINT, ENTRA_STEPS, MICROSOFT_GRAPH_URL, OUTLOOK_CALENDAR_SCOPE, OUTLOOK_CALENDAR_WRITE_SCOPE } from "../_shared/microsoft/preset";
import { MICROSOFT_CLIENT_GUIDE } from "../_shared/microsoft/setup";

export default defineSource({
  id: "outlook-calendar",
  label: "Outlook Calendar",
  tagline: "Events, attendees and descriptions",
  icon: "calendar",
  category: "email-calendar",
  order: 480,
  regions: "*",
  hosts: ["graph.microsoft.com", "login.microsoftonline.com"],
  url: MICROSOFT_GRAPH_URL,
  auth: "oauth",
  itemId: (url) => linkParam(url, "ItemID"),
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["calendar", "calendar.rsvp", "calendar.write"] }],
  capabilities: {
    calendar: { name: "Outlook", choiceStorage: "chosen-on", dayLink: "https://outlook.office.com/calendar/view/day/{date}" } satisfies CalendarOptions,
    "calendar.rsvp": { scope: OUTLOOK_CALENDAR_WRITE_SCOPE, canClearAnswer: false, sendsPendingOnEnable: false } satisfies CalendarRsvpOptions,
    "calendar.write": { freeBusy: true, scope: OUTLOOK_CALENDAR_WRITE_SCOPE } satisfies CalendarWriteOptions,
  },
  scope: OUTLOOK_CALENDAR_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Microsoft",
  readTools: ["list_events", "get_event", "search_events", "list_calendars"],
  recipes: ["calendar-meetings", "calendar-sync", "custom"],
  clientIdHint: CLIENT_ID_HINT,
  ask: { tools: ["search_events", "list_events", "get_event"], kind: "event" },
  help: `If you registered Athena for Outlook, paste the same ID and secret. If not, register it once, free. ${ENTRA_STEPS} Athena reads your calendar, and changes it only when you turn on answering invites or adding events.`,
  app: { clientGuide: MICROSOFT_CLIENT_GUIDE },
});
