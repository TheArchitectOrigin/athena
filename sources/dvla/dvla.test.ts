// DVLA's Vehicle Enquiry: its answers read into the vehicle contract (shapes from VES v1.2.0), the key check, and the
// contract kit on made-up fixtures.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { vehicleContract } from "../../lib/capabilities/vehicle.test-kit";
import { CarKeyError } from "../_shared/uk-car/http";
import { checkDvlaKey, dvlaVehicle, readVes, VES_URL } from "./api";
import { VES_SAMPLE } from "./fixtures/ves";
import manifest from "./manifest";

test("VES: the published example reads as make, colour, year, fuel and two dues", () => {
  assert.deepEqual(readVes(VES_SAMPLE), {
    make: "ROVER",
    model: null,
    colour: "Blue",
    year: 2004,
    fuel: "PETROL",
    dues: [
      // "No details held by DVLA": no status, so the stale date isn't a due.
      { what: "inspection", on: null, status: null },
      { what: "tax", on: "2017-12-25", status: "lapsed" },
    ],
    tests: null,
    recall: null,
  });
  assert.equal(readVes({ errors: [{ status: "404", title: "Vehicle Not Found" }] }), null);
  assert.equal(readVes(null), null);
  // Only the required field: everything else is null.
  assert.deepEqual(readVes({ registrationNumber: "X1" })!.dues, [{ what: "inspection", on: null, status: null }, { what: "tax", on: null, status: null }]);
});

test("VES statuses: SORN and not taxed for the road have no date; Valid and Not valid keep theirs", () => {
  const dues = (over: Record<string, unknown>) => readVes({ ...VES_SAMPLE, ...over })!.dues;
  assert.deepEqual(dues({ taxStatus: "SORN" })[1], { what: "tax", on: null, status: "off_road" });
  assert.deepEqual(dues({ taxStatus: "Not Taxed for on Road Use" })[1], { what: "tax", on: null, status: "not_for_road" });
  assert.deepEqual(dues({ taxStatus: "Taxed", taxDueDate: "2027-04-01" })[1], { what: "tax", on: "2027-04-01", status: "valid" });
  assert.deepEqual(dues({ motStatus: "Valid", motExpiryDate: "2026-12-01" })[0], { what: "inspection", on: "2026-12-01", status: "valid" });
  assert.deepEqual(dues({ motStatus: "Not valid", motExpiryDate: "2025-12-01" })[0], { what: "inspection", on: "2025-12-01", status: "lapsed" });
});

type Reply = { status?: number; body: unknown };
const realFetch = globalThis.fetch;
let answer: (reg: string, key: string) => Reply = () => ({ status: 599, body: {} });
let sent: Array<{ url: string; body: string }> = [];
beforeEach(() => {
  sent = [];
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    const body = String(init.body ?? "");
    sent.push({ url, body });
    if (url !== VES_URL) return new Response("not stubbed", { status: 599 });
    const r = answer(JSON.parse(body).registrationNumber, (init.headers as Record<string, string>)["x-api-key"]);
    return Response.json(r.body, { status: r.status ?? 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const FIXTURES = (reg: string, key: string): Reply => {
  if (key !== "made-up-key") return { status: 403, body: { message: "Forbidden" } };
  if (reg === "A") return { status: 400, body: { errors: [{ status: "400", code: "105", title: "Invalid vrn number" }] } };
  if (reg === "AB12CDE") return { body: { ...VES_SAMPLE, registrationNumber: reg, make: "FORD", colour: "BLUE", yearOfManufacture: 2019, taxStatus: "Taxed", taxDueDate: "2027-04-01", motStatus: "Valid", motExpiryDate: "2026-12-01" } };
  return { status: 404, body: { errors: [{ status: "404", title: "Vehicle Not Found" }] } };
};

test("the key check sends no registration; a bad key is the owner's to fix; a busy DVLA isn't", async () => {
  answer = FIXTURES;
  await checkDvlaKey({ token: "made-up-key" });
  assert.deepEqual(sent.map((s) => JSON.parse(s.body)), [{ registrationNumber: "A" }]);
  await assert.rejects(checkDvlaKey({ token: "wrong" }), (e: unknown) => e instanceof CarKeyError && e.owner && /didn't accept the key/.test(e.message));
  await assert.rejects(checkDvlaKey({ token: " " }), (e: unknown) => e instanceof CarKeyError && e.owner && /Paste your DVLA API key/.test(e.message));
  answer = () => ({ status: 503, body: {} });
  await assert.rejects(checkDvlaKey({ token: "made-up-key" }), (e: unknown) => e instanceof CarKeyError && !e.owner && /busy/.test(e.message));
});

test("the registration goes in a POST body, never the URL", async () => {
  answer = FIXTURES;
  await dvlaVehicle().lookup("AB12CDE", "made-up-key");
  assert.equal(sent[0].url, VES_URL);
  assert.ok(!sent[0].url.includes("AB12CDE"));
});

vehicleContract("DVLA", {
  manifest,
  implementation: dvlaVehicle(),
  secrets: { token: "made-up-key" },
  fixtures: () => {
    answer = FIXTURES;
  },
  refused: () => {
    answer = () => ({ status: 403, body: { message: "Forbidden" } });
  },
  plates: [
    { typed: " ab12 cde ", stored: "AB12CDE", shown: "AB12 CDE" },
    { typed: "K-123-ABC", stored: "K123ABC", shown: "K123ABC" },
    { typed: "ABCDEFG", stored: null },
    { typed: "123", stored: null },
    { typed: "AB12CDEFGH", stored: null },
  ],
  lookups: [
    { registration: "AB12CDE", expect: { make: "FORD", colour: "BLUE", year: 2019, dues: [{ what: "inspection", on: "2026-12-01", status: "valid" }, { what: "tax", on: "2027-04-01", status: "valid" }] } },
    { registration: "ZZ99ZZZ", expect: "notFound" },
  ],
});
