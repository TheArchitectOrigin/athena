// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:
// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.
import type { SourceServer } from "../netlify/lib/sources";
import fastmail from "./fastmail/server";
import gmail from "./gmail/server";
import google_calendar from "./google-calendar/server";
import google_docs from "./google-docs/server";
import icloud_calendar from "./icloud-calendar/server";
import icloud_contacts from "./icloud-contacts/server";
import lichess from "./lichess/server";
import outlook_calendar from "./outlook-calendar/server";
import outlook_mail from "./outlook-mail/server";
import todoist from "./todoist/server";

export const SOURCE_SERVERS: readonly SourceServer[] = [fastmail, gmail, google_calendar, google_docs, icloud_calendar, icloud_contacts, lichess, outlook_calendar, outlook_mail, todoist];
