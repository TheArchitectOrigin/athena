// iCloud Calendar: CalDAV with an app-specific password (netlify/lib/connectors/icloud-direct.ts over the generic
// DAV session in icloud-dav.ts), and the calendar contracts.
import { defineServer } from "../../netlify/lib/sources";
import { icloudAdapter, icloudCalendarChoices } from "../../netlify/lib/connectors/icloud-direct";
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
