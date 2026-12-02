// Run: npx tsx --test sources/opensky/opensky.test.ts
// OpenSky against the flights contract kit (lib/capabilities/flights.test-kit.ts), on made-up state vectors.
import { flightsContract } from "../../lib/capabilities/flights.test-kit";
import { zonedToInstant } from "../../lib/dates";
import type { BookingLike } from "../../lib/trip-text";
import { openSkyFlights } from "./api";
import manifest from "./manifest";

const DAY = "2026-11-09";
const at = (t: string, tz = "Europe/London") => zonedToInstant(DAY, t, tz);
const flight = (over: Partial<BookingLike> = {}): BookingLike => ({
  id: "f1",
  kind: "flight",
  status: "confirmed",
  title: "BA 432",
  provider: "British Airways",
  reference: "TESTREF2",
  start_date: DAY,
  starts_at: at("10:40").toISOString(),
  start_tz: "Europe/London",
  start_place: "Heathrow T5",
  start_city: "London",
  end_date: DAY,
  ends_at: at("13:20", "Europe/Lisbon").toISOString(),
  end_tz: "Europe/Lisbon",
  end_place: "Lisbon Airport T1",
  end_city: "Lisbon",
  seat: "",
  ...over,
});
// [icao24, callsign, country, time_position, last_contact, lon, lat, altitude, on_ground, velocity]
const plane = (onGround: boolean) => ({ time: 1, states: [["abc123", "BAW432  ", "Testland", 1, 1_762_680_000, -0.45, 51.47, onGround ? null : 900, onGround, onGround ? 0 : 120]] });

flightsContract("OpenSky", {
  manifest,
  implementation: openSkyFlights,
  answer: () => plane(true),
  cases: [
    // On the ground 20 minutes after its time: delayed, with the booking's terminal.
    { booking: flight(), now: at("11:00"), expect: { flight: "BA 432", state: "delayed", late: 0, scheduled: "10:40", expected: null, arrives: null, gate: null, terminal: "5", belt: null } },
    // Too early for OpenSky to see anything: no request, no answer.
    { booking: flight(), now: at("08:00"), expect: null },
    // No flight number.
    { booking: flight({ title: "Holiday flight", provider: "" }), now: at("11:00"), expect: null },
  ],
});

flightsContract("OpenSky in the air", {
  manifest,
  implementation: openSkyFlights,
  answer: () => plane(false),
  cases: [{ booking: flight(), now: at("10:50"), expect: { flight: "BA 432", state: "departed", late: 0, scheduled: "10:40", expected: null, arrives: null, gate: null, terminal: null, belt: null } }],
});
