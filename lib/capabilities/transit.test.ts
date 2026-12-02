// Run: npx tsx --test lib/capabilities/transit.test.ts
// The transit capabilities: which source answers where (covers first, then the owner's country, regional before
// global), the checks on a manifest's data, and every registered source's data passing them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { departuresCapabilityProblems, linesCapabilityProblems, pickPlanner, rankOffers, readLineStatus, routeCapabilityProblems, type PlannerOffer, type RouteImplementation, type Spot } from "./transit";
import { flightsCapabilityProblems } from "./flights";
import { weatherCapabilityProblems } from "./weather";

const box = (s: number, w: number, n: number, e: number) => (p: Spot) => p.lat > s && p.lat < n && p.lng > w && p.lng < e;
const impl = (covers: (p: Spot) => boolean): RouteImplementation => ({ covers, route: async () => null });
const offer = (id: string, regions: "*" | string[], order: number, modes: PlannerOffer["capability"]["modes"], covers: (p: Spot) => boolean): PlannerOffer => ({
  id,
  source: id.replace(/-/g, "_"),
  label: id,
  regions,
  order,
  capability: { name: id, modes },
  implementation: impl(covers),
  key: null,
});

const google = offer("google-routes", "*", 770, ["transit", "walk", "cycle", "drive"], () => true);
const tfl = offer("tfl", ["GB"], 780, ["transit", "walk", "cycle"], box(51.28, -0.52, 51.7, 0.34));
// Made up: a planner for Amsterdam, listed for the Netherlands, later in the directory than Google.
const amsterdamPlanner = offer("city-planner", ["NL"], 900, ["transit", "walk"], box(52.27, 4.73, 52.43, 5.07));
const amsterdam = { from: { lat: 52.3731, lng: 4.8922 }, to: { lat: 52.3389, lng: 4.8721 } };
const london = { from: { lat: 51.5362, lng: -0.1033 }, to: { lat: 51.5354, lng: -0.1246 } };
const id = (p: ReturnType<typeof pickPlanner>) => (p && typeof p === "object" ? p.id : p);

test("a planner for another city wins over Google there, whoever the owner is; Google times the rest", () => {
  const all = [google, tfl, amsterdamPlanner];
  for (const country of ["GB", "NL", "US", null]) {
    assert.equal(id(pickPlanner(all, { ...amsterdam, mode: "transit" }, country)), "city-planner", `owner in ${country}`);
    assert.equal(id(pickPlanner(all, { ...amsterdam, mode: "walk" }, country)), "city-planner");
    // It doesn't time drives or bikes: Google does.
    assert.equal(id(pickPlanner(all, { ...amsterdam, mode: "drive" }, country)), "google-routes");
    assert.equal(id(pickPlanner(all, { ...amsterdam, mode: "cycle" }, country)), "google-routes");
    // In London, TfL; anywhere else, Google.
    assert.equal(id(pickPlanner(all, { ...london, mode: "transit" }, country)), "tfl");
    assert.equal(id(pickPlanner(all, { from: { lat: 48.85, lng: 2.35 }, to: { lat: 48.86, lng: 2.34 }, mode: "transit" }, country)), "google-routes");
  }
  // A journey that leaves the city isn't covered.
  assert.equal(id(pickPlanner(all, { from: amsterdam.from, to: { lat: 51.92, lng: 4.48 }, mode: "transit" }, "NL")), "google-routes");
  // With no Google, a drive has no planner, and a journey nobody covers has none.
  assert.equal(id(pickPlanner([tfl, amsterdamPlanner], { ...amsterdam, mode: "drive" }, "NL")), "no_key");
  assert.equal(id(pickPlanner([tfl, amsterdamPlanner], { from: { lat: 48.85, lng: 2.35 }, to: { lat: 48.86, lng: 2.34 }, mode: "transit" }, "NL")), null);
});

test("two that cover a place: the owner's country first, then regional before global, then directory order", () => {
  const nl = offer("nl-planner", ["NL"], 950, ["transit"], () => true);
  const be = offer("be-planner", ["BE"], 940, ["transit"], () => true);
  assert.deepEqual(rankOffers([google, nl, be], "NL").map((o) => o.id), ["nl-planner", "be-planner", "google-routes"]);
  assert.deepEqual(rankOffers([google, nl, be], "BE").map((o) => o.id), ["be-planner", "nl-planner", "google-routes"]);
  assert.deepEqual(rankOffers([google, nl, be], null).map((o) => o.id), ["be-planner", "nl-planner", "google-routes"]);
  assert.deepEqual(rankOffers([google, offer("other", "*", 10, ["transit"], () => true)], "GB").map((o) => o.id), ["other", "google-routes"]);
});

test("a manifest's capability data is checked, in words", () => {
  assert.deepEqual(routeCapabilityProblems({ name: "City planner", modes: ["transit"] }), []);
  assert.match(routeCapabilityProblems({ modes: ["boat"] }).join("\n"), /name.*\n.*modes/s);
  assert.match(routeCapabilityProblems({ name: "X", modes: ["transit"], trafficAware: true }).join(), /only for a planner that times drives/);
  assert.match(routeCapabilityProblems({ name: "X", modes: ["transit"], area: "London" }).join(), /unknown field area/);
  assert.deepEqual(linesCapabilityProblems({ name: "City lines" }), []);
  assert.deepEqual(departuresCapabilityProblems({ name: "City trains", stations: "UIC" }), []);
  assert.match(departuresCapabilityProblems({ name: "City trains" }).join(), /station codes/);
  assert.deepEqual(flightsCapabilityProblems({ has: { gates: true, schedule: true, terminal: true } }), []);
  assert.match(flightsCapabilityProblems({ has: { gates: true } }).join(), /schedule/);
  assert.deepEqual(weatherCapabilityProblems({ name: "City weather", days: 7 }), []);
  assert.equal(readLineStatus({ id: "x", name: "X line", level: "minor", description: "minor delays", reason: null })?.level, "minor");
  assert.equal(readLineStatus({ id: "x", name: "X line", severity: 9, description: "minor delays", reason: null }), null, "a level, not a number");
});

test("every registered source's transit, flights and weather data passes its checks", () => {
  const checks = { "transit.route": routeCapabilityProblems, "transit.lines": linesCapabilityProblems, "transit.departures": departuresCapabilityProblems, flights: flightsCapabilityProblems, weather: weatherCapabilityProblems } as const;
  let seen = 0;
  for (const m of SOURCE_MANIFESTS)
    for (const [cap, check] of Object.entries(checks)) {
      const data = m.capabilities[cap as keyof typeof checks];
      if (data === undefined) continue;
      seen++;
      assert.deepEqual(check(data), [], `${m.id}: ${cap}`);
    }
  assert.ok(seen >= 5, "TfL's two, Google's, National Rail's and OpenSky's");
});
