// Outlook Calendar against the calendar contract kit, on a stand-in for Microsoft Graph with made-up calendars.
import { afterEach, beforeEach } from "node:test";
import { calendarContract } from "../../lib/capabilities/calendar.test-kit";
import { MOVE_MARKER } from "../../lib/capabilities/calendar";
import { OUTLOOK_CALENDAR_WRITE_SCOPE } from "../../lib/presets/microsoft";
import type { Connector } from "../../lib/connectors";
import { microsoftAdapter, openMicrosoft } from "../../netlify/lib/connectors/microsoft-direct";
import { GRAPH, graphRetryWaits, isCreatePost, isCreatedDelete, isMovePatch, isRsvpPost } from "../../netlify/lib/connectors/microsoft-graph";
import manifest from "./manifest";

const DAY = Math.floor(Date.now() / 86_400_000) * 86_400_000;
const graphTime = (days: number, hour: number) => new Date(DAY + days * 86_400_000 + hour * 3_600_000).toISOString().slice(0, 19);
const EVENTS = [
  { id: "o_review", subject: "Design review", start: { dateTime: graphTime(1, 14), timeZone: "UTC" }, end: { dateTime: graphTime(1, 15), timeZone: "UTC" }, isAllDay: false, responseStatus: { response: "notResponded" }, attendees: [{ emailAddress: { address: "priya@example.com", name: "Priya Shah" } }] },
  { id: "o_holiday", subject: "Bank holiday", start: { dateTime: graphTime(2, 0), timeZone: "UTC" }, end: { dateTime: graphTime(3, 0), timeZone: "UTC" }, isAllDay: true },
];
const CALENDARS = [
  { id: "AAMkMain", name: "Calendar", isDefaultCalendar: true, canEdit: true, owner: { name: "Sam", address: "owner@example.com" } },
  { id: "AAMkFamily", name: "Family", isDefaultCalendar: false, canEdit: true, owner: { name: "Sam", address: "owner@example.com" } },
];

const realFetch = globalThis.fetch;
beforeEach(() => {
  graphRetryWaits.ms = [1, 1];
  globalThis.fetch = (async (input: string | URL) => {
    const u = new URL(String(input));
    const p = u.pathname.replace("/v1.0/", "");
    const body = (() => {
      if (p === "me") return { mail: "owner@example.com" };
      if (p === "me/calendar") return { id: "AAMkMain" };
      if (p === "me/calendars") return { value: CALENDARS };
      if (p.endsWith("/calendarView")) return { value: EVENTS };
      throw new Error(`No stand-in for ${p}`);
    })();
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const account = (scope: string = manifest.scope): Connector =>
  ({ id: "00000000-0000-4000-8000-0000000000c3", name: "Outlook Calendar", provider: "outlook-calendar", auth_type: "oauth", scope, oauth: {}, calendars: null, url: manifest.url, status: "connected" }) as unknown as Connector;
const secrets = { ownClient: { client_id: "c", client_secret: "s" }, tokens: { access_token: "t", refresh_token: "r", expires_in: 3600, obtained_at: Date.now() } };
const allOn = `${manifest.scope} ${OUTLOOK_CALENDAR_WRITE_SCOPE} ${MOVE_MARKER}`;
const when = (h: number) => ({ dateTime: `2026-11-06T${String(h).padStart(2, "0")}:00:00`, timeZone: "UTC" });

calendarContract({
  source: "outlook-calendar",
  listEvents: async () => (await openMicrosoft(account(), secrets)).call("list_events", { startTime: new Date(DAY).toISOString(), endTime: new Date(DAY + 7 * 86_400_000).toISOString() }),
  choices: async () => (await openMicrosoft(account(), secrets)).calendars!(),
  tools: (on) => microsoftAdapter.tools(account(on ? allOn : manifest.scope)).map((t) => t.name),
  writes: ["calendar.rsvp", "calendar.write"],
  gates: [
    {
      name: "the invite answer",
      check: (r) => isRsvpPost((r as { url: string }).url, (r as { body: unknown }).body),
      allows: [{ url: `${GRAPH}/me/events/o_review/accept`, body: { sendResponse: true } }],
      refuses: [
        { url: `${GRAPH}/me/events/o_review/accept`, body: { sendResponse: true, comment: "From Athena" } },
        { url: `${GRAPH}/me/events/o_review/forward`, body: { sendResponse: true } },
      ],
    },
    {
      name: "the move",
      check: (r) => isMovePatch((r as { url: string }).url, (r as { body: unknown }).body),
      allows: [{ url: `${GRAPH}/me/events/o_review`, body: { start: when(10), end: when(11) } }],
      refuses: [
        { url: `${GRAPH}/me/events/o_review`, body: { start: when(10), end: when(11), subject: "Renamed" } },
        { url: `${GRAPH}/me/events/o_review`, body: { start: when(11), end: when(10) } },
      ],
    },
    {
      name: "adding an event",
      check: (r) => isCreatePost((r as { url: string }).url, (r as { body: unknown }).body),
      allows: [{ url: `${GRAPH}/me/events`, body: { subject: "Call", start: when(10), end: when(11) } }],
      refuses: [{ url: `${GRAPH}/me/events`, body: { subject: "Call", start: when(10), end: when(11), isOnlineMeeting: true } }],
    },
    {
      name: "removing an event Athena added",
      check: (r) => isCreatedDelete((r as { url: string }).url, (r as { body?: unknown }).body),
      allows: [{ url: `${GRAPH}/me/events/o_review` }],
      refuses: [{ url: `${GRAPH}/me/events/o_review`, body: {} }],
    },
  ],
});
