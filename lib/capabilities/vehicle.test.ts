// The vehicle capability: records checked against the contract, several registers merged per vehicle, plates and
// units, and a made-up second register that joins DVLA through a manifest and a server module alone.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { defineServer } from "../../netlify/lib/sources";
import { registerImplementations, vehicleRegisters } from "../../netlify/lib/car-api";
import { SOURCE_SERVERS } from "../../sources/server";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { readVes } from "../../sources/dvla/api";
import { VES_SAMPLE } from "../../sources/dvla/fixtures/ves";
import { defineSource } from "../sources/types";
import { carCard, wantedRenewals, type CarVehicle } from "../car";
import { refreshCars, type CarRegister } from "../car-sync";
import { memoryCar } from "../car-sync.fixtures";
import { vehicleContract } from "./vehicle.test-kit";
import "./vehicle.server";
import {
  checkVehicleRecord,
  distanceUnit,
  fromKm,
  mergeRecords,
  milesToKm,
  normalisePlate,
  showPlate,
  VEHICLE_REGISTERS,
  vehicleCapabilityProblems,
  vehicleImplementation,
  vehicleRegistersOf,
  type VehicleLookup,
  type VehicleRecord,
} from "./vehicle";

const blank: VehicleRecord = { make: null, model: null, colour: null, year: null, fuel: null, dues: [], tests: null, recall: null };

test("the registry: every vehicle register's manifest fits the contract and its server implements it", () => {
  assert.ok(VEHICLE_REGISTERS.length >= 2);
  for (const r of VEHICLE_REGISTERS) {
    const m = SOURCE_MANIFESTS.find((x) => x.id === r.id)!;
    assert.deepEqual(vehicleCapabilityProblems(m.capabilities.vehicle), [], r.id);
  }
  assert.deepEqual(
    registerImplementations().map((r) => r.info.id),
    VEHICLE_REGISTERS.map((r) => r.id),
    "each register's server module implements vehicle",
  );
  assert.ok(SOURCE_SERVERS.length);
});

test("records: the contract's shape is checked, nothing more is kept", () => {
  const ok = checkVehicleRecord({ ...blank, make: " Ford ", dues: [{ what: "tax", on: "2027-04-01", status: "valid" }], tests: [{ date: "2026-01-02", passed: true, km: 1000, notes: [{ kind: "advisory", text: "Tyre worn" }] }], extra: "dropped" });
  assert.equal(ok.make, "Ford");
  assert.equal("extra" in ok, false);
  for (const bad of [
    null,
    { ...blank, dues: [{ what: "mot", on: null, status: null }] },
    { ...blank, dues: [{ what: "tax", on: "1 Dec", status: null }] },
    { ...blank, dues: [{ what: "tax", on: null, status: "Taxed" }] },
    { ...blank, dues: [{ what: "tax", on: null, status: null }, { what: "tax", on: null, status: null }] },
    { ...blank, tests: [{ date: "2026-01-02", passed: true, km: 10.5, notes: [] }] },
    { ...blank, tests: [{ date: "2025-01-02", passed: true, km: 1, notes: [] }, { date: "2026-01-02", passed: true, km: 2, notes: [] }] },
    { ...blank, recall: "No" },
    { ...blank, year: 20 },
  ])
    assert.throws(() => checkVehicleRecord(bad), JSON.stringify(bad));
});

test("plates and units", () => {
  const rules = { min: 2, max: 8, mixed: false, show: [{ pattern: "^[A-Z]{2}\\d{2}[A-Z]{2}$", breaks: [2, 4], sep: "-" }], example: "AB-12-CD" };
  assert.deepEqual(vehicleCapabilityProblems({ country: "NL", name: "Example", plate: rules }), []);
  assert.equal(normalisePlate(rules, "ab-12-cd"), "AB12CD");
  assert.equal(showPlate(rules, "AB12CD"), "AB-12-CD");
  assert.equal(showPlate(rules, "1ABC23"), "1ABC23");
  assert.deepEqual(vehicleCapabilityProblems({ country: "nl", name: "", plate: { ...rules, example: "!" } }).length, 3);
  assert.equal(distanceUnit("GB"), "mi");
  assert.equal(distanceUnit("NL"), "km");
  for (const miles of [1, 26_545, 41_830, 199_999]) assert.equal(fromKm(milesToKm(miles), "mi"), miles, "a whole-mile reading survives km and back");
});

test("merging: a field from the first register that has it, a due's latest date, tests once each, any recall", () => {
  const a: VehicleRecord = { ...blank, make: "FORD", colour: "BLUE", dues: [{ what: "inspection", on: "2026-12-01", status: "valid" }, { what: "tax", on: null, status: "off_road" }] };
  const b: VehicleRecord = { ...blank, make: "Ford", model: "Focus", dues: [{ what: "inspection", on: "2026-12-01", status: null }], tests: [{ date: "2025-12-01", passed: true, km: 100, notes: [] }], recall: false };
  const m = mergeRecords([{ source: "a", record: a }, { source: "b", record: b, tests: true }]);
  assert.equal(m.make, "FORD");
  assert.equal(m.model, "Focus");
  assert.deepEqual(m.dues.inspection, { what: "inspection", on: "2026-12-01", status: "valid", source: "b" }, "a tie goes to the register with the tests; the status still comes through");
  assert.deepEqual(m.dues.tax, { what: "tax", on: null, status: "off_road", source: "a" });
  assert.equal(m.recall, false);
  const later = mergeRecords([{ source: "a", record: { ...a, dues: [{ what: "inspection", on: "2027-01-01", status: "valid" }] } }, { source: "b", record: b, tests: true }]);
  assert.equal(later.dues.inspection!.source, "a", "the later date wins");
  assert.equal(mergeRecords([{ source: "a", record: a }, { source: "b", record: { ...b, recall: true } }]).recall, true);
  assert.equal(mergeRecords([{ source: "b", record: b }, { source: "c", record: b }]).tests!.length, 1);
  assert.equal(mergeRecords([{ source: "a", record: a }]).tests, null);
});

// ---------- A made-up second register: GB insurance cover, from a manifest and a server module alone ----------

const cover = defineSource({
  id: "example-cover",
  label: "Example cover register",
  tagline: "Made up, for tests",
  icon: "car",
  category: "travel",
  order: 820,
  regions: ["GB"],
  hosts: ["cover.example.com"],
  url: "https://cover.example.com",
  auth: "token",
  scope: "",
  readTools: [],
  recipes: [],
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["vehicle"] }],
  capabilities: { vehicle: { country: "GB", name: "Example Cover", plate: { min: 2, max: 8, mixed: true, show: [{ pattern: "^[A-Z]{2}\\d{2}[A-Z]{3}$", breaks: [4] }], example: "AB12 CDE" } } },
  dues: { insurance: { label: "Insurance", remind: [30, 7, 0] } },
  help: "A made-up register for tests.",
});

let coverDown = false;
const coverImpl = vehicleImplementation<string>({
  credentials: (s) => s.token?.trim() || null,
  async lookup(registration, key): Promise<VehicleLookup> {
    const res = await fetch(`https://cover.example.com/v1/cover?key=${encodeURIComponent(key)}`, { method: "POST", body: registration });
    if (res.status === 404) return { notFound: true };
    if (!res.ok) return { error: "Example Cover didn't accept the key." };
    const b = (await res.json()) as { until: string; colour: string };
    return { ok: { ...blank, colour: b.colour, model: "Focus", dues: [{ what: "insurance", on: b.until, status: "valid" }] } };
  },
});
const coverServer = defineServer(cover, { capabilities: { vehicle: coverImpl } });

const realFetch = globalThis.fetch;
beforeEach(() => {
  coverDown = false;
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (url.hostname !== "cover.example.com") return new Response("not stubbed", { status: 599 });
    if (coverDown || url.searchParams.get("key") !== "made-up-cover-key") return Response.json({}, { status: 403 });
    if (String(init.body) !== "AB12CDE") return Response.json({}, { status: 404 });
    return Response.json({ until: "2027-02-01", colour: "Grey" });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

vehicleContract("A made-up cover register", {
  manifest: cover,
  implementation: coverImpl,
  secrets: { token: "made-up-cover-key" },
  fixtures: () => {
    coverDown = false;
  },
  refused: () => {
    coverDown = true;
  },
  plates: [{ typed: "ab12 cde", stored: "AB12CDE", shown: "AB12 CDE" }],
  lookups: [
    { registration: "AB12CDE", expect: { dues: [{ what: "insurance", on: "2027-02-01", status: "valid" }] } },
    { registration: "ZZ99ZZZ", expect: "notFound" },
  ],
});

test("a second register merges with DVLA's record: DVLA's make and dates, its insurance, a renewal credited to it", async () => {
  const manifests = [...SOURCE_MANIFESTS, cover];
  const registers = vehicleRegistersOf(manifests);
  const both = registerImplementations([...SOURCE_SERVERS, coverServer], manifests);
  assert.deepEqual(both.map((r) => r.info.id).slice(-1), ["example-cover"], "it joins the registry by its manifest");
  // The registers with their keys, from made-up accounts: DVLA's key, the cover register's key, DVSA has none.
  const dvlaRecord = readVes({ ...VES_SAMPLE, registrationNumber: "AB12CDE", make: "FORD", colour: "BLUE", taxStatus: "Taxed", taxDueDate: "2027-04-01", motStatus: "Valid", motExpiryDate: "2026-12-01" })!;
  const asked = await vehicleRegisters({
    registers: both.map((r) => (r.info.id === "dvla" ? { ...r, implementation: { credentials: r.implementation.credentials, lookup: async () => ({ ok: dvlaRecord }) } } : r)),
    accounts: {
      list: async () => [
        { id: "c-dvla", provider: "dvla", auth_type: "token", oauth: {}, has_token: true, updated_at: "2026-11-01T00:00:00Z" },
        { id: "c-cover", provider: "example-cover", auth_type: "token", oauth: {}, has_token: true, updated_at: "2026-11-01T00:00:00Z" },
      ],
      secrets: async (id) => ({ token: id === "c-dvla" ? "made-up-dvla-key" : "made-up-cover-key" }),
    },
  });
  assert.deepEqual(asked.map((r) => [r.id, r.ready]), [["dvla", true], ["dvsa-mot", false], ["example-cover", true]]);

  const car = memoryCar(asked as CarRegister[]);
  const v: CarVehicle = { id: "v1", registration: "AB12CDE", country: "GB", added_on: "2026-11-01", fetched_on: null, records: {}, assets: {} };
  await car.ports.save({ vehicles: [v] });
  const [read] = (await refreshCars("2026-11-10", car.ports)).vehicles;
  assert.deepEqual(Object.keys(read.records).sort(), ["dvla", "example_cover"]);
  assert.equal(read.problem, null);

  const card = carCard(read, "2026-11-10", undefined, registers);
  assert.equal(card.label, "Ford Focus", "DVLA's make, the cover register's model");
  assert.equal(card.colour, "BLUE", "DVLA comes first for a field both have");
  assert.equal(card.inspection.on, "2026-12-01");
  assert.equal(card.tax.on, "2027-04-01");
  assert.deepEqual(
    wantedRenewals(read, undefined, registers).map((r) => [r.name, r.renews_on, r.provider, r.source_id]),
    [
      ["Ford Focus MOT", "2026-12-01", "DVLA", "dvla"],
      ["Ford Focus tax", "2027-04-01", "DVLA", "dvla"],
      ["Ford Focus insurance", "2027-02-01", "Example Cover", "example_cover"],
    ],
  );
  assert.deepEqual([...car.assets.values()].map((a) => a.source_id), ["dvla", "dvla", "example_cover"], "Life admin gets all three, each with its register's source_id");
});
