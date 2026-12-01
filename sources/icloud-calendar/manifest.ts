// iCloud Calendar: CalDAV with an app-specific password (netlify/lib/connectors/icloud-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { APPLE_ID, ICLOUD_CALDAV_URL, ICLOUD_HELP } from "../../lib/presets/apple";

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
  capabilities: { calendar: {}, "calendar.rsvp": {}, "calendar.write": { freeBusy: false } },
  scope: "",
  ownClientLabel: "Apple",
  username: APPLE_ID,
  readTools: ["list_events", "get_event", "search_events", "list_calendars"],
  recipes: ["calendar-meetings", "calendar-sync", "custom"],
  ask: { tools: ["search_events", "list_events", "get_event"], kind: "event" },
  help: `${ICLOUD_HELP} Athena can read your calendar but never change it.`,
});
