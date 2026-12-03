/**
 * The calendar capabilities: `calendar` (read events and pick calendars), `calendar.rsvp` (send the owner's answer
 * to an invite) and `calendar.write` (move an event the owner organises, add one, undo one Athena added; guests'
 * free or busy times when the calendar shows them). Pure: types, validators and what each source's manifest says,
 * shared by the server, the app and the tests.
 *
 * The tools are Google Calendar's names and shapes, which every calendar source answers with (sources/_shared/google/calendar.ts,
 * sources/_shared/microsoft/calendar.ts, sources/_shared/apple/calendar.ts): list_events, get_event, search_events and list_calendars to read;
 * respond_to_event, move_event, create_event and undo_create_event to write, each behind its owner switch
 * (lib/capabilities/writes.ts). A new calendar source answers the same tools with the same JSON, says what it
 * provides in its manifest, and runs calendar.test-kit.ts against its own made-up fixtures.
 *
 * Writes go through core code only: lib/rsvp.ts (CalendarPort) and lib/scheduling.ts (SchedulingPort), with the
 * adapters checking the exact shape of each request.
 */
import type { SourceManifest } from "../sources/types";
import { SOURCE_MANIFESTS } from "#sources/index";
import type { CalendarEventLite } from "../availability";

// ---------- What a manifest says ----------

/** `capabilities.calendar` in a manifest. */
export interface CalendarOptions {
  /** What messages call it: "Google Calendar", "Outlook", "iCloud Calendar". */
  name: string;
  /**
   * How the account keeps which calendars Athena reads. "chosen-on": the ids switched on, in `connectors.calendars`
   * (null means the main calendar alone, and calendars found later stay off). "chosen-off": the ids switched off, in
   * `scope` beside Athena's markers, so a calendar found later is read.
   */
  choiceStorage: "chosen-on" | "chosen-off";
  /** Where "Open in calendar" goes when the calendar gave no link: "{date}" is the day as YYYY/MM/DD. */
  dayLink?: string;
}

/** `capabilities["calendar.rsvp"]`: answering invites ("Let Athena answer invites"). */
export interface CalendarRsvpOptions {
  /** The permission the switch asks for: an OAuth scope, or Athena's own marker ("athena:…") kept in `scope`. */
  scope: string;
  /** Can an answer be taken back to "no reply"? Outlook and CalDAV have no way to. */
  canClearAnswer: boolean;
  /**
   * Turning the switch on sends the answers given in Athena that the calendar doesn't have yet, straight away. True
   * for a source that switches on without signing in again; an OAuth source sends them when the sign-in comes back.
   */
  sendsPendingOnEnable: boolean;
}

/** `capabilities["calendar.write"]`: adding and moving events ("Let Athena add and update events"). */
export interface CalendarWriteOptions {
  /** Shows other people's busy times (Google's freeBusy, Graph's getSchedule): the free_busy tool. */
  freeBusy: boolean;
  /** The provider's write permission, added at sign-in when the switch is on. None for a source with no scopes. */
  scope?: string;
}

/** The marker in `scope` for "Let Athena add and update events": every calendar source, any provider. */
export const MOVE_MARKER = "athena:move-events";
export const EVENTS_SWITCH = "Let Athena add and update events";
export const RSVP_SWITCH = "Let Athena answer invites";

// ---------- Tools ----------

export const RSVP_TOOL = "respond_to_event";
export const MOVE_TOOL = "move_event";
export const CREATE_TOOL = "create_event";
/** Undo of create_event: deletes one event, only one Athena added. */
export const UNDO_CREATE_TOOL = "undo_create_event";
/** Guests' busy times (Google freeBusy, Graph getSchedule): a read, busy or free only. */
export const FREE_BUSY_TOOL = "free_busy";
/** The reads every calendar source answers. */
export const CALENDAR_READ_TOOLS = ["list_events", "get_event", "search_events", "list_calendars"] as const;

/** One event in a list_events or get_event reply: the fields Athena reads (calendar-sync.ts, precheck.ts). */
export interface ListedEvent {
  id?: string;
  summary?: string;
  /** ISO 8601 with an offset, or YYYY-MM-DD for an all-day event. */
  start?: string;
  end?: string;
  allDay?: boolean;
  /** "confirmed", "tentative" or "cancelled". */
  status?: string;
  /** Google's types; "default" or left out for an ordinary event. */
  eventType?: string;
  location?: string;
  /** The owner's own answer: accepted, tentative, declined, needsAction. */
  myResponse?: string;
  /** "Name <email>" or the address. */
  attendees?: string[];
  /** Guests left out of `attendees` to keep the listing short. */
  moreAttendees?: number;
  calendarId?: string;
}

/** A list_events reply. */
export interface ListedEvents {
  events: ListedEvent[];
  nextPageToken?: string;
}

/** One calendar on the account, for the picker (GET /api/connectors/:id/calendars). */
export interface CalendarChoice {
  id: string;
  name: string;
  color?: string;
  /** The account's main calendar (Google's primary, Outlook's default). */
  primary?: boolean;
  /** Someone else's calendar, shared with the owner. */
  shared: boolean;
  /** Who shared it, when the calendar says ("Rowan Thorne"). */
  owner?: string;
  /** The owner's own calendar, shared with other people. */
  sharedByYou: boolean;
  /** A public calendar the owner subscribes to (holidays, sports). */
  subscribed?: boolean;
  /** Events in the next 30 days, so the busy ones are easy to spot. */
  upcoming: number;
  chosen: boolean;
}

/** A calendar a tool reads: its id and, for labelling events, its name. */
export interface ChosenCalendar {
  id: string;
  name: string;
  primary: boolean;
}

// ---------- Ports: what core code needs from a calendar account ----------

/** "Going", "Maybe", "Declined", or no answer. */
export type RsvpAnswer = "going" | "maybe" | "declined" | "none";

/** Sends one answer to a calendar (calendar.rsvp). Throws with a plain-English message when it can't. */
export interface CalendarPort {
  /** `series`: CalDAV, one date of a repeating invite, and the owner chose "All of them". */
  respond(connectorId: string, invite: { calendarId: string; eventId: string; answer: RsvpAnswer; series?: boolean }): Promise<void>;
}

export interface PersonBusy {
  email: string;
  status: "known" | "unknown";
  busy: Array<{ start: string; end: string }>;
  hours?: { days: number[]; start: string; end: string; tz: string };
}

export interface Moved {
  before: { start: string; end: string };
  after: { start: string; end: string };
  /** How many guests the calendar tells. */
  guests: number;
  summary: string;
}

/** The fields an event Athena adds may have: nothing else is ever sent. */
export interface NewEvent {
  summary: string;
  start: string;
  end: string;
  timeZone: string;
  location?: string;
  description?: string;
  attendees: Array<{ email: string; name?: string }>;
  /** A to-do's focus block: no guests, busy. */
  block?: true;
  /** As Google's Focus time (Settings → Features → Days, "Block time as Focus time"); other calendars ignore it. */
  focusTime?: true;
}

export interface Created {
  id: string;
  calendarId: string;
  link: string;
  guests: number;
}

/** What finding a time and adding or moving an event need from calendar accounts (calendar, calendar.write). */
export interface SchedulingPort {
  /** The owner's events in a range, on the calendars they switched on for this account. */
  events(accountId: string, from: Date, to: Date): Promise<CalendarEventLite[]>;
  /** Busy times for these addresses: busy or free only. Only for a source whose calendar.write says freeBusy. */
  freeBusy(accountId: string, emails: string[], from: Date, to: Date): Promise<PersonBusy[]>;
  /** A new start (and end) for one event the owner organises; `expect` is the start Athena last saw. */
  move(accountId: string, req: { calendarId: string; eventId: string; start: string; end?: string; expect?: string }): Promise<Moved>;
  /** The calendars on this account the owner switched on and can add events to, main first. */
  calendars(accountId: string): Promise<Array<{ id: string; name: string; primary: boolean }>>;
  /** Add one event (create_event). Only the fields here reach the calendar. */
  create(accountId: string, req: NewEvent & { calendarId: string }): Promise<Created>;
  /** Undo of create: delete one event Athena added (the adapter checks calendar_creates too). */
  removeCreated(accountId: string, req: { calendarId: string; eventId: string }): Promise<void>;
}

// ---------- Validators ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const optStr = (o: Record<string, unknown>, k: string) => o[k] === undefined || typeof o[k] === "string";
const ISO = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

/** Problems with one listed event, against the contract; empty when it fits. */
export function listedEventProblems(e: unknown): string[] {
  if (!isObj(e)) return ["an event is an object"];
  const out: string[] = [];
  for (const k of ["id", "summary", "start", "end", "status", "eventType", "location", "myResponse", "calendarId"]) if (!optStr(e, k)) out.push(`${k} is a string`);
  if (typeof e.id !== "string" || !e.id) out.push("id is set");
  for (const k of ["start", "end"]) if (typeof e[k] === "string" && !ISO.test(e[k] as string)) out.push(`${k} is ISO 8601 with an offset, or a date`);
  if (e.allDay !== undefined && typeof e.allDay !== "boolean") out.push("allDay is true or false");
  if (e.allDay === true && typeof e.start === "string" && e.start.length !== 10) out.push("an all-day start is a date");
  if (e.attendees !== undefined && !(Array.isArray(e.attendees) && e.attendees.every((a) => typeof a === "string"))) out.push("attendees are strings");
  if (e.moreAttendees !== undefined && !(Number.isInteger(e.moreAttendees) && (e.moreAttendees as number) > 0)) out.push("moreAttendees is a positive count");
  if (typeof e.status === "string" && !["confirmed", "tentative", "cancelled"].includes(e.status)) out.push(`status "${e.status}" isn't confirmed, tentative or cancelled`);
  return out;
}

/** A list_events reply's text, read against the contract. `{}` (nothing in the range) is no events. Null when it isn't one. */
export function readListedEvents(text: string): ListedEvents | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  if (!Object.keys(v).length) return { events: [] };
  if (!Array.isArray(v.events) || !optStr(v, "nextPageToken")) return null;
  return { events: v.events as ListedEvent[], ...(typeof v.nextPageToken === "string" ? { nextPageToken: v.nextPageToken } : {}) };
}

/** Problems with one calendar choice; empty when it fits. */
export function calendarChoiceProblems(c: unknown): string[] {
  if (!isObj(c)) return ["a calendar is an object"];
  const out: string[] = [];
  if (typeof c.id !== "string" || !c.id) out.push("id is set");
  if (typeof c.name !== "string") out.push("name is a string");
  for (const k of ["shared", "sharedByYou", "chosen"]) if (typeof c[k] !== "boolean") out.push(`${k} is true or false`);
  if (!(Number.isInteger(c.upcoming) && (c.upcoming as number) >= 0)) out.push("upcoming is a count");
  return out;
}

// ---------- Sources, from the registry ----------

type Account = { provider: string; scope: string };
const byId = new Map<string, SourceManifest>(SOURCE_MANIFESTS.map((m) => [m.id, m]));
const opts = <T>(provider: string | undefined, cap: "calendar" | "calendar.rsvp" | "calendar.write"): T | undefined =>
  provider ? (byId.get(provider)?.capabilities[cap] as T | undefined) : undefined;
const scopes = (c: Account) => c.scope.split(/\s+/);

/** Every source that provides calendar events, in directory order. */
export const CALENDAR_SOURCES: readonly string[] = SOURCE_MANIFESTS.filter((m) => m.capabilities.calendar).map((m) => m.id);

/** Is this a calendar source (on any of its connections)? */
export const isCalendarSource = (provider: string | undefined): boolean => !!opts<CalendarOptions>(provider, "calendar");

/** "Google Calendar", "Outlook", "iCloud Calendar"; "your calendar" for anything else. */
export function calendarName(provider: string | undefined): string {
  return opts<CalendarOptions>(provider, "calendar")?.name ?? "your calendar";
}

/** How the account keeps its choice of calendars, or undefined for a source that isn't a calendar. */
export const choiceStorage = (provider: string | undefined): CalendarOptions["choiceStorage"] | undefined => opts<CalendarOptions>(provider, "calendar")?.choiceStorage;

/** Where "Open in calendar" goes for a day (YYYY-MM-DD) when the calendar gave no link of its own; "" when it has none. */
export function calendarDayLink(provider: string | undefined, date: string): string {
  return opts<CalendarOptions>(provider, "calendar")?.dayLink?.replace("{date}", date.replace(/-/g, "/")) ?? "";
}

/** The permission "Let Athena answer invites" asks for, or undefined when the source can't answer invites. */
export const rsvpScopeOf = (provider: string | undefined): string | undefined => opts<CalendarRsvpOptions>(provider, "calendar.rsvp")?.scope;

/** Has this calendar account been allowed to answer invites? */
export function canRsvp(c: Account): boolean {
  const scope = rsvpScopeOf(c.provider);
  return !!scope && scopes(c).includes(scope);
}

/** Can an answer go back to "no reply" on this source? */
export const canClearAnswer = (provider: string | undefined): boolean => !!opts<CalendarRsvpOptions>(provider, "calendar.rsvp")?.canClearAnswer;

/** Does switching on answering send the waiting answers straight away (no sign-in in between)? */
export const sendsPendingOnEnable = (provider: string | undefined): boolean => !!opts<CalendarRsvpOptions>(provider, "calendar.rsvp")?.sendsPendingOnEnable;

/** Can this source add and move events (calendar.write)? */
export const writesEvents = (provider: string | undefined): boolean => !!opts<CalendarWriteOptions>(provider, "calendar.write");

/** Has this calendar account been allowed to add events and move ones the owner organises? */
export function canMove(c: Account): boolean {
  return writesEvents(c.provider) && scopes(c).includes(MOVE_MARKER);
}

/** Does this source show other people's busy times? */
export const showsFreeBusy = (provider: string | undefined): boolean => !!opts<CalendarWriteOptions>(provider, "calendar.write")?.freeBusy;

/** The provider's calendar write permission, added at sign-in when adding and moving is on. */
export const calendarWriteScope = (provider: string | undefined): string | undefined => opts<CalendarWriteOptions>(provider, "calendar.write")?.scope;
