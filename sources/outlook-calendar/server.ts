// Outlook Calendar: Microsoft's adapter (netlify/lib/connectors/microsoft-direct.ts), shared with Outlook mail, and the calendar contracts.
import { defineServer } from "../../netlify/lib/sources";
import { microsoftAdapter } from "../../netlify/lib/connectors/microsoft-direct";
import { choicesFromAccount, sharedRsvpPort, sharedSchedulingPort } from "../../lib/capabilities/calendar.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: microsoftAdapter,
  capabilities: { calendar: choicesFromAccount, "calendar.rsvp": { port: sharedRsvpPort }, "calendar.write": { port: sharedSchedulingPort } },
});
