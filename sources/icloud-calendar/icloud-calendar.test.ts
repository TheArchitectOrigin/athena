// iCloud Calendar against the calendar contract kit, on a stand-in CalDAV server with made-up calendars
// (netlify/lib/connectors/fixtures/icloud-dav.ts).
import { afterEach, beforeEach } from "node:test";
import { calendarContract } from "../../lib/capabilities/calendar.test-kit";
import { MOVE_MARKER } from "../../lib/capabilities/calendar";
import { ICLOUD_RSVP_MARKER } from "../../lib/presets/apple";
import type { Connector } from "../../lib/connectors";
import { icloudCalendarChoices, icloudTools, openIcloud } from "../../netlify/lib/connectors/icloud-direct";
import { davRetryWaits } from "../../netlify/lib/connectors/icloud-dav";
import { isNewEventIcs, newEventIcs } from "../../netlify/lib/connectors/icloud-create";
import { onlyTimesChanged } from "../../netlify/lib/connectors/icloud-move";
import { onlyPartstatChanged } from "../../netlify/lib/connectors/icloud-rsvp";
import * as F from "../../netlify/lib/connectors/fixtures/icloud-dav";

const CAL_HOME = "https://p42-caldav.icloud.com/123456789/calendars/";
const realFetch = globalThis.fetch;
beforeEach(() => {
  davRetryWaits.ms = [1, 1];
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const u = String(input);
    const m = init.method ?? "GET";
    const body = (() => {
      if (m === "PROPFIND" && u === "https://caldav.icloud.com/") return F.CALDAV_PRINCIPAL;
      if (m === "PROPFIND" && u === "https://caldav.icloud.com/123456789/principal/") return F.CALDAV_HOME;
      if (m === "PROPFIND" && u === CAL_HOME) return F.CALENDARS;
      if (m === "REPORT" && u === `${CAL_HOME}home/`) return F.HOME_REPORT;
      if (m === "REPORT" && u.startsWith(CAL_HOME)) return F.EMPTY_REPORT;
      throw new Error(`No stand-in for ${m} ${u}`);
    })();
    return new Response(body, { status: 207, headers: { "Content-Type": "application/xml" } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const SECRETS = { username: "jordan@ic.example", token: "abcd-efgh-ijkl-mnop" };
const account = (scope = ""): Connector =>
  ({ id: "00000000-0000-4000-8000-0000000000c4", name: "iCloud Calendar", provider: "icloud-calendar", auth_type: "token", url: "", oauth: {}, scope, status: "connected" }) as unknown as Connector;
const NOW = new Date("2026-11-04T12:00:00Z");
const made = newEventIcs({ summary: "Call", start: new Date("2026-11-06T10:00:00Z"), end: new Date("2026-11-06T10:30:00Z"), attendees: [] }, { uid: "made-1", organizer: "jordan@ic.example", now: NOW });

calendarContract({
  source: "icloud-calendar",
  listEvents: async () => (await openIcloud(account(), SECRETS, { now: () => NOW, timeZone: "Europe/London" })).call("list_events", { startTime: "2026-10-19T00:00:00", endTime: "2026-11-17T00:00:00" }),
  choices: () => icloudCalendarChoices(account(), SECRETS, NOW),
  tools: (on) => icloudTools(account(on ? `${ICLOUD_RSVP_MARKER} ${MOVE_MARKER}` : "")).map((t) => t.name),
  writes: ["calendar.rsvp", "calendar.write"],
  gates: [
    {
      name: "the invite answer",
      check: (r) => onlyPartstatChanged((r as string[])[0], (r as string[])[1], ["jordan@ic.example"]),
      allows: [[F.DENTIST_ICS, F.DENTIST_ICS]],
      refuses: [[F.DENTIST_ICS, F.DENTIST_ICS.replace(/SUMMARY:[^\r\n]*/, "SUMMARY:Renamed")]],
    },
    {
      name: "the move",
      check: (r) => onlyTimesChanged((r as string[])[0], (r as string[])[1]),
      allows: [[F.DENTIST_ICS, F.DENTIST_ICS.replace("20261104T161500", "20261104T171500")]],
      refuses: [[F.DENTIST_ICS, F.DENTIST_ICS.replace(/SUMMARY:[^\r\n]*/, "SUMMARY:Renamed")]],
    },
    {
      name: "adding an event",
      check: (r) => isNewEventIcs(r as string),
      allows: [made],
      refuses: [made.replace("END:VEVENT", "RRULE:FREQ=DAILY\r\nEND:VEVENT"), made.replace("END:VEVENT", "BEGIN:VALARM\r\nACTION:DISPLAY\r\nEND:VALARM\r\nEND:VEVENT")],
    },
  ],
});

// The DAV session is generic CalDAV: iCloud is one server; any other gets only its own host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { davHost, davServer, ICLOUD } from "../../netlify/lib/connectors/icloud-dav";

test("CalDAV: a server given by address is sent the password only at its own host, and starts at /.well-known/caldav", () => {
  const s = davServer("https://cloud.example.com");
  assert.equal(s.start, "https://cloud.example.com/.well-known/caldav");
  assert.equal(s.name, "cloud.example.com");
  assert.ok(davHost(s, "https://cloud.example.com/remote.php/dav/"));
  assert.ok(!davHost(s, "https://evil.example.net/remote.php/dav/"));
  assert.ok(!davHost(s, "http://cloud.example.com/"));
  assert.equal(davServer("https://caldav.example.org/dav/").start, "https://caldav.example.org/dav/");
  assert.throws(() => davServer("http://cloud.example.com"));
  assert.ok(davHost(ICLOUD.caldav, "https://p42-caldav.icloud.com/1/calendars/"));
  assert.ok(!davHost(ICLOUD.caldav, "https://cloud.example.com/"));
});
