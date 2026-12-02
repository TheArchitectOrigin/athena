// Run: npx tsx --test sources/national-rail/national-rail.test.ts
// National Rail against the transit.departures contract kit (lib/capabilities/transit.test-kit.ts), on a made-up board.
import { departuresContract } from "../../lib/capabilities/transit.test-kit";
import type { BookingLike } from "../../lib/trip-text";
import { nationalRailDepartures } from "./board";
import manifest from "./manifest";

const now = new Date("2026-11-09T06:45:00Z");
const train = (over: Partial<BookingLike> = {}): BookingLike => ({
  id: "b1",
  kind: "train",
  status: "confirmed",
  title: "To Bristol",
  provider: "A train company",
  reference: "TESTREF1",
  start_date: "2026-11-09",
  starts_at: "2026-11-09T07:10:00Z",
  start_tz: "Europe/London",
  start_place: "London Paddington",
  start_city: "London",
  end_date: "2026-11-09",
  ends_at: "2026-11-09T08:46:00Z",
  end_tz: "Europe/London",
  end_place: "Bristol Temple Meads",
  end_city: "Bristol",
  seat: "",
  ...over,
});

departuresContract("National Rail", {
  manifest,
  implementation: nationalRailDepartures,
  now,
  answer: (url) =>
    url.pathname.endsWith("/PAD")
      ? {
          trainServices: [
            { std: "07:10", etd: "07:19", platform: "4", delayReason: "Made-up signalling fault", destination: [{ locationName: "Bristol Temple Meads", crs: "BRI" }] },
            { std: "07:40", etd: "Cancelled", isCancelled: true, cancelReason: "Made-up crew shortage" },
          ],
        }
      : { trainServices: [] },
  covers: [{ start_tz: "Europe/London", country: "FR" }, { start_tz: null, country: "GB" }, { start_tz: null, country: null }],
  notCovers: [{ start_tz: "Europe/Paris", country: "GB" }, { start_tz: null, country: "NL" }],
  stations: [["London Paddington", "PAD"], ["Temple Meads", "BRI"], ["London", null], ["Amsterdam Centraal", null]],
  cases: [
    {
      booking: train(),
      expect: { from: "PAD", to: "BRI", from_name: "London Paddington", scheduled: "07:10", expected: "07:19", late: 9, state: "late", platform: "4", destination: "Bristol Temple Meads", reason: "Made-up signalling fault" },
    },
    {
      booking: train({ starts_at: "2026-11-09T07:40:00Z" }),
      expect: { from: "PAD", to: "BRI", from_name: "London Paddington", scheduled: "07:40", expected: null, late: 0, state: "cancelled", platform: null, destination: "Bristol Temple Meads", reason: "Made-up crew shortage" },
    },
    { booking: train({ start_place: "Bristol Temple Meads", end_place: "London Paddington" }), expect: null },
    { booking: train({ start_place: "Somewhere Halt", start_city: "Nowhere" }), expect: null },
  ],
});
