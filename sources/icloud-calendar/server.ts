// iCloud Calendar: CalDAV with an app-specific password (sources/_shared/apple/adapter.ts over the generic
// DAV session in sources/_shared/apple/dav.ts), and the calendar contracts.
import { defineServer } from "../../netlify/lib/sources";
import { icloudAdapter, icloudCalendarChoices } from "../_shared/apple/adapter";
import { sharedRsvpPort, sharedSchedulingPort } from "../../lib/capabilities/calendar.server";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: icloudAdapter,
  capabilities: {
    // Read with the stored Apple ID and password: every calendar, with the ones switched off kept in `scope`.
    calendar: { choicesNeedAccount: false, choices: ({ connector, secrets }) => icloudCalendarChoices(connector, secrets) },
    "calendar.rsvp": { port: sharedRsvpPort },
    "calendar.write": { port: sharedSchedulingPort },
  },
});
