// iCloud Calendar: CalDAV with an app-specific password (sources/_shared/apple/adapter.ts).
import { defineSource } from "../../lib/sources/types";
import type { CalendarOptions, CalendarRsvpOptions, CalendarWriteOptions } from "../../lib/capabilities/calendar";
import { APPLE_ID, ICLOUD_CALDAV_URL, ICLOUD_HELP, ICLOUD_RSVP_MARKER } from "../../lib/presets/apple";
import { ICLOUD_APP } from "../_shared/apple/setup";

export default defineSource({
  id: "icloud-calendar",
  label: "iCloud Calendar",
  tagline: "Events, attendees and notes",
  icon: "calendar",
  category: "email-calendar",
  order: 580,
  regions: "*",
  hosts: ["caldav.icloud.com"],
  url: ICLOUD_CALDAV_URL,
  auth: "token",
  connections: [{ id: "token", auth: "token", via: "direct", provides: ["calendar", "calendar.rsvp", "calendar.write"] }],
  capabilities: {
    calendar: { name: "iCloud Calendar", choiceStorage: "chosen-off", dayLink: "https://www.icloud.com/calendar/" } satisfies CalendarOptions,
    "calendar.rsvp": { scope: ICLOUD_RSVP_MARKER, canClearAnswer: false, sendsPendingOnEnable: true } satisfies CalendarRsvpOptions,
    "calendar.write": { freeBusy: false } satisfies CalendarWriteOptions,
  },
  scope: "",
  ownClientLabel: "Apple",
  username: APPLE_ID,
  readTools: ["list_events", "get_event", "search_events", "list_calendars"],
  recipes: ["calendar-meetings", "calendar-sync", "custom"],
  ask: { tools: ["search_events", "list_events", "get_event"], kind: "event" },
  help: `${ICLOUD_HELP} Athena reads your calendar, and changes it only when you turn on answering invites or adding events.`,
  app: ICLOUD_APP,
});
