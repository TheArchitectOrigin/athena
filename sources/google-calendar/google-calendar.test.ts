// Google Calendar against the calendar contract kit, on a stand-in for the Calendar API with made-up calendars.
import { afterEach, beforeEach } from "node:test";
import { calendarContract } from "../../lib/capabilities/calendar.test-kit";
import { MOVE_MARKER } from "../../lib/capabilities/calendar";
import { CALENDAR_WRITE_SCOPE } from "../_shared/google/api";
import type { Connector } from "../../lib/connectors";
import { googleAdapter, openGoogle } from "../../netlify/lib/connectors/google-direct";
import { isCreateInsert, isCreatedDelete, isMovePatch, isRsvpPatch, retryWaits } from "../../netlify/lib/connectors/google-api";
import manifest from "./manifest";

const DAY = Math.floor(Date.now() / 86_400_000) * 86_400_000;
const at = (days: number, hour: number) => new Date(DAY + days * 86_400_000 + hour * 3_600_000).toISOString();
const EVENTS = [
  { id: "g_review", summary: "Design review", start: { dateTime: at(1, 14) }, end: { dateTime: at(1, 15) }, attendees: [{ email: "owner@example.com", self: true, responseStatus: "needsAction" }, { email: "priya@example.com", displayName: "Priya Shah", responseStatus: "accepted" }] },
  { id: "g_holiday", summary: "Bank holiday", start: { date: at(2, 0).slice(0, 10) }, end: { date: at(3, 0).slice(0, 10) } },
];
const CALENDARS = [
  { id: "owner@example.com", summary: "owner@example.com", summaryOverride: "Sam", primary: true, accessRole: "owner", backgroundColor: "#4986e7" },
  { id: "family@group.calendar.example.com", summary: "Family", accessRole: "owner" },
];

const realFetch = globalThis.fetch;
beforeEach(() => {
  retryWaits.ms = [1, 1];
  globalThis.fetch = (async (input: string | URL) => {
    const u = new URL(String(input));
    const body = (() => {
      if (u.pathname === "/calendar/v3/calendars/primary") return { id: "owner@example.com", timeZone: "Europe/London" };
      if (u.pathname === "/calendar/v3/users/me/calendarList") return { items: CALENDARS };
      if (/\/events$/.test(u.pathname)) return { items: EVENTS, timeZone: "Europe/London" };
      throw new Error(`No stand-in for ${u.pathname}`);
    })();
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const account = (scope: string = manifest.scope): Connector =>
  ({ id: "00000000-0000-4000-8000-0000000000c1", name: "Google Calendar", provider: "google-calendar", auth_type: "oauth", scope, oauth: {}, calendars: null, url: manifest.url, status: "connected" }) as unknown as Connector;
const secrets = { ownClient: { client_id: "c", client_secret: "s" }, tokens: { access_token: "t", refresh_token: "r", expires_in: 3600, obtained_at: Date.now() } };
const allOn = `${manifest.scope} ${CALENDAR_WRITE_SCOPE} ${MOVE_MARKER}`;
const EVENT_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events/g_review?sendUpdates=all";

calendarContract({
  source: "google-calendar",
  listEvents: async () => (await openGoogle(account(), secrets)).call("list_events", { startTime: at(0, 0), endTime: at(7, 0) }),
  choices: async () => (await openGoogle(account(), secrets)).calendars!(),
  tools: (on) => googleAdapter.tools(account(on ? allOn : manifest.scope)).map((t) => t.name),
  writes: ["calendar.rsvp", "calendar.write"],
  gates: [
    {
      name: "the invite answer",
      check: isRsvpPatch,
      allows: [{ method: "PATCH", url: EVENT_URL, body: { attendeesOmitted: true, attendees: [{ email: "owner@example.com", responseStatus: "accepted" }] } }],
      refuses: [
        { method: "PATCH", url: EVENT_URL, body: { attendeesOmitted: true, attendees: [{ email: "owner@example.com", responseStatus: "accepted" }], summary: "Renamed" } },
        { method: "PATCH", url: EVENT_URL, body: { attendees: [{ email: "owner@example.com", responseStatus: "accepted" }, { email: "priya@example.com", responseStatus: "declined" }], attendeesOmitted: true } },
      ],
    },
    {
      name: "the move",
      check: isMovePatch,
      allows: [{ method: "PATCH", url: EVENT_URL, body: { start: { dateTime: "2026-11-06T10:00:00Z" }, end: { dateTime: "2026-11-06T11:00:00Z" } } }],
      refuses: [
        { method: "PATCH", url: EVENT_URL, body: { start: { dateTime: "2026-11-06T10:00:00Z" }, end: { dateTime: "2026-11-06T11:00:00Z" }, location: "Elsewhere" } },
        { method: "PATCH", url: EVENT_URL, body: { start: { dateTime: "2026-11-06T11:00:00Z" }, end: { dateTime: "2026-11-06T10:00:00Z" } } },
      ],
    },
    {
      name: "adding an event",
      check: isCreateInsert,
      allows: [{ method: "POST", url: "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all", body: { summary: "Call", start: { dateTime: "2026-11-06T10:00:00Z" }, end: { dateTime: "2026-11-06T10:30:00Z" } } }],
      refuses: [{ method: "POST", url: "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all", body: { summary: "Call", start: { dateTime: "2026-11-06T10:00:00Z" }, end: { dateTime: "2026-11-06T10:30:00Z" }, recurrence: ["RRULE:FREQ=DAILY"] } }],
    },
    {
      name: "removing an event Athena added",
      check: isCreatedDelete,
      allows: [{ method: "DELETE", url: EVENT_URL }],
      refuses: [{ method: "DELETE", url: "https://www.googleapis.com/calendar/v3/calendars/primary/events/g_review" }],
    },
  ],
});
