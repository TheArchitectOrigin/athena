/**
 * The server half of the calendar capabilities: what a source's server.ts implements for `calendar`,
 * `calendar.rsvp` and `calendar.write` (lib/capabilities/calendar.ts has the contract). Adding them to
 * CapabilityImplementations makes defineServer require them from every source whose connections provide them.
 */
import type { Connector, ConnectorSecrets } from "../connectors";
import type { DirectAccount } from "../../netlify/lib/connectors/direct";
import type { CalendarChoice, CalendarPort, SchedulingPort } from "./calendar";

/** `calendar`: the picker's calendars. */
export interface CalendarSource {
  /**
   * Every calendar on the account, how busy each is and whether Athena reads it. `account` is the account opened
   * through its own connection (so a renewed sign-in is kept), for a source that reads them there.
   */
  choices(input: { connector: Connector; secrets: ConnectorSecrets; account?: DirectAccount }): Promise<CalendarChoice[]>;
  /** Whether choices needs the opened account. */
  choicesNeedAccount: boolean;
}

/** `calendar.rsvp`: the port lib/rsvp.ts sends answers through. Loaded when it's needed. */
export interface CalendarRsvpSource {
  port(): Promise<CalendarPort>;
}

/** `calendar.write`: the port lib/scheduling.ts adds and moves events through. Loaded when it's needed. */
export interface CalendarWriteSource {
  port(): Promise<SchedulingPort>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    calendar: CalendarSource;
    "calendar.rsvp": CalendarRsvpSource;
    "calendar.write": CalendarWriteSource;
  }
}

/** Choices from the opened account (Google Calendar, Outlook: chosen-on, read through the connection). */
export const choicesFromAccount: CalendarSource = {
  choicesNeedAccount: true,
  async choices({ account }) {
    if (!account?.calendars) throw new Error("This account can't list its calendars");
    return account.calendars();
  },
};

/** The ports every calendar source shares today: their tools have Google Calendar's names and shapes. */
export const sharedRsvpPort = (): Promise<CalendarPort> => import("../../netlify/lib/connectors/calendar-rsvp").then((m) => m.calendarPort);
export const sharedSchedulingPort = (): Promise<SchedulingPort> => import("../../netlify/lib/connectors/calendar-scheduling").then((m) => m.schedulingPort);
