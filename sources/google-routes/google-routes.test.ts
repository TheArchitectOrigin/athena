// Run: npx tsx --test sources/google-routes/google-routes.test.ts
// Google Maps routes against the transit.route contract kit (lib/capabilities/transit.test-kit.ts), on made-up answers.
import { routeContract } from "../../lib/capabilities/transit.test-kit";
import { googleRoute } from "./api";
import manifest from "./manifest";

const bristol = { lat: 51.4545, lng: -2.5879 };
const clifton = { lat: 51.4645, lng: -2.6177 };
const arriveBy = new Date("2026-11-09T13:00:00Z");
const mode = (init: RequestInit) => (JSON.parse(String(init.body)) as { travelMode: string }).travelMode;

routeContract("Google Maps", {
  manifest,
  implementation: googleRoute,
  inside: [bristol, { lat: 52.3731, lng: 4.8922 }, { lat: -33.8688, lng: 151.2093 }],
  outside: [],
  answer: (_url, init) => ({ TRANSIT: {}, WALK: { routes: [{ duration: "1534s" }] }, BICYCLE: { routes: [{ duration: "600s" }] }, DRIVE: { routes: [{ duration: "1320s" }] } })[mode(init)] ?? null,
  cases: [
    // No transit route: on foot instead.
    { q: { from: bristol, to: clifton, arriveBy, mode: "transit" }, expect: { minutes: 26, mode: "walk" } },
    { q: { from: bristol, to: clifton, arriveBy, mode: "cycle" }, expect: { minutes: 10, mode: "cycle" } },
    { q: { from: bristol, to: clifton, arriveBy, mode: "drive" }, expect: { minutes: 22, mode: "drive" } },
  ],
});
