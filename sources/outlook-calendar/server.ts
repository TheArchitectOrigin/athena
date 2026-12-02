// Outlook Calendar: Microsoft's adapter (sources/_shared/microsoft/adapter.ts), shared with Outlook mail, and the calendar contracts.
import { defineServer } from "../../netlify/lib/sources";
import { microsoftAdapter } from "../_shared/microsoft/adapter";
import { choicesFromAccount, sharedRsvpPort, sharedSchedulingPort } from "../../lib/capabilities/calendar.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: microsoftAdapter,
  capabilities: { calendar: choicesFromAccount, "calendar.rsvp": { port: sharedRsvpPort }, "calendar.write": { port: sharedSchedulingPort } },
});
