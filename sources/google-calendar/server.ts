// Google Calendar: Google's adapter (netlify/lib/connectors/google-direct.ts), shared with Gmail, and the calendar contracts.
import { defineServer } from "../../netlify/lib/sources";
import { googleAdapter } from "../../netlify/lib/connectors/google-direct";
import { choicesFromAccount, sharedRsvpPort, sharedSchedulingPort } from "../../lib/capabilities/calendar.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: googleAdapter,
  capabilities: { calendar: choicesFromAccount, "calendar.rsvp": { port: sharedRsvpPort }, "calendar.write": { port: sharedSchedulingPort } },
});
