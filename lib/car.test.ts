// Run: npx tsx --test lib/car.test.ts
// The car's pure parts: plates by the registers' rules, labels, renewals, the card and Due soon's words, on records in
// the vehicle contract (what DVLA and DVSA send is tested in their own folders).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { VehicleRecord } from "./capabilities/vehicle";
import { readMot } from "../sources/dvsa-mot/api";
import { MOT_SAMPLE, NEW_REG_SAMPLE } from "../sources/dvsa-mot/fixtures/mot";
import { BAD_PLATE, carCard, carDueKinds, mergedOf, notFoundWords, plateCountry, showRegistration, upgradeVehicle, vehicleLabel, vehicleLabels, wantedRenewals, type CarVehicle } from "./car";

const vehicle = (over: Partial<CarVehicle> = {}): CarVehicle => ({ id: "v1", registration: "AA51AAA", country: "GB", added_on: "2026-11-01", fetched_on: "2026-11-10", records: {}, assets: {}, ...over });
const blank: VehicleRecord = { make: null, model: null, colour: null, year: null, fuel: null, dues: [], tests: null, recall: null };
/** What DVLA sends for a taxed car with an MOT. */
const ves = (over: Partial<VehicleRecord> = {}): VehicleRecord => ({
  ...blank,
  make: "FORD",
  colour: "BLUE",
  year: 2019,
  fuel: "PETROL",
  dues: [
    { what: "inspection", on: "2026-12-01", status: "valid" },
    { what: "tax", on: "2027-04-01", status: "valid" },
  ],
  ...over,
});
const mot = readMot(MOT_SAMPLE)!;

test("registrations: by the registers' plate rules, GB for a UK plate, spaced for the owner", () => {
  assert.deepEqual(plateCountry(" ab12 cde "), { registration: "AB12CDE", country: "GB" });
  assert.equal(plateCountry("ABCDEFG"), null);
  assert.equal(showRegistration("AB12CDE", "GB"), "AB12 CDE");
  assert.equal(showRegistration("K123ABC", "GB"), "K123ABC");
  assert.equal(showRegistration("AB12CDE", "ZZ"), "AB12CDE", "no register for the country: as stored");
  assert.equal(BAD_PLATE, "That doesn't look like a registration number. Type it as it is on the plate, like AB12 CDE.");
});

test("dates: the MOT from either register (the later), tax from DVLA, none while it's off the road", () => {
  const m = (records: CarVehicle["records"]) => mergedOf(vehicle({ records }));
  assert.equal(m({ dvla: ves() }).dues.inspection!.on, "2026-12-01");
  assert.equal(m({ dvsa_mot: mot }).dues.inspection!.on, "2026-03-01");
  assert.equal(m({ dvla: ves(), dvsa_mot: mot }).dues.inspection!.source, "dvla");
  assert.equal(m({ dvsa_mot: readMot(NEW_REG_SAMPLE)! }).dues.inspection!.on, "2027-03-13");
  const sorn = ves({ dues: [{ what: "inspection", on: "2026-12-01", status: "valid" }, { what: "tax", on: null, status: "off_road" }] });
  assert.deepEqual(wantedRenewals(vehicle({ records: { dvla: sorn } })).map((r) => r.what), ["inspection"]);
  assert.equal(m({ dvsa_mot: mot }).dues.tax, undefined, "no DVLA, no tax date");
});

test("labels: make and model, else colour and make; two alike get their plate's start; never the whole registration", () => {
  assert.equal(vehicleLabel(vehicle({ records: { dvsa_mot: mot } })), "Ford Focus");
  assert.equal(vehicleLabel(vehicle({ records: { dvla: ves({ make: "ROVER", colour: "Blue" }) } })), "Blue Rover");
  assert.equal(vehicleLabel(vehicle({ records: { dvla: ves({ make: "BMW", colour: null }) } })), "BMW");
  assert.equal(vehicleLabel(vehicle()), "Your car");
  const a = vehicle({ id: "a", registration: "AB12CDE", records: { dvla: ves({ make: "ROVER", colour: "Blue" }) } });
  const b = vehicle({ id: "b", registration: "XY34ZZZ", records: { dvla: ves({ make: "ROVER", colour: "Blue" }) } });
  const labels = vehicleLabels([a, b]);
  assert.equal(labels.get("a"), "Blue Rover (AB12)");
  assert.equal(labels.get("b"), "Blue Rover (XY34)");
  for (const r of wantedRenewals(a, labels.get("a"))) assert.ok(!r.name.includes("AB12CDE"));
});

test("renewals: named by the car and the register's word, with who it's with and the source that gave the date", () => {
  assert.deepEqual(
    wantedRenewals(vehicle({ records: { dvla: ves() } })).map((r) => [r.name, r.renews_on, r.provider, r.source_id]),
    [["Blue Ford MOT", "2026-12-01", "DVLA", "dvla"], ["Blue Ford tax", "2027-04-01", "DVLA", "dvla"]],
  );
  // DVSA's latest pass gives the same date DVLA holds: credited to DVSA, which has the test behind it.
  const same = { ...mot, dues: [{ what: "inspection" as const, on: "2026-12-01", status: null }] };
  assert.deepEqual(wantedRenewals(vehicle({ records: { dvla: ves(), dvsa_mot: same } })).map((r) => [r.what, r.provider, r.source_id]), [["inspection", "DVSA", "dvsa_mot"], ["tax", "DVLA", "dvla"]]);
});

test("the card: status, last test, readings in miles for a GB car, and the latest test's advisories", () => {
  const card = carCard(vehicle({ records: { dvla: ves(), dvsa_mot: mot } }), "2026-11-10");
  assert.equal(card.label, "Ford Focus");
  assert.equal(card.plate, "AA51 AAA");
  assert.equal(card.year, 2019);
  assert.equal(card.colour, "BLUE");
  assert.equal(card.inspection_word, "MOT");
  assert.deepEqual(card.inspection, { on: "2026-12-01", days: 21, status: "valid" });
  assert.deepEqual(card.tax, { on: "2027-04-01", days: 142, status: "valid" });
  assert.equal(card.unit, "mi");
  assert.deepEqual(card.last_test, { date: "2025-02-17", passed: true, distance: 41830 });
  assert.deepEqual(card.readings.map((m) => m.date), ["2023-02-19", "2024-02-20", "2025-02-17"]);
  assert.equal(card.readings[1].distance, Math.round(55000 / 1.609344), "a reading taken in km, shown in miles");
  assert.equal(card.per_year, 7700);
  assert.deepEqual(card.advisories, ["Left front tyre worn close to the legal limit or worn on edge", "Front brake disc worn, pitted or scored, but not seriously weakened", "Right rear registration plate lamp inoperative"]);
  assert.equal(card.recall, false);
  assert.deepEqual(card.has, { record: true, tax: true, tests: true });
  assert.deepEqual(card.offer, { tax: "DVLA", tests: "DVSA MOT history" });
});

test("the card without a register: says what adding one would give", () => {
  const only = carCard(vehicle({ records: { dvsa_mot: mot } }), "2026-11-10");
  assert.deepEqual(only.has, { record: true, tax: false, tests: true });
  const none = carCard(vehicle(), "2026-11-10");
  assert.deepEqual(none.has, { record: false, tax: false, tests: false });
  assert.equal(none.inspection.on, null);
  assert.equal(none.last_test, null);
});

test("words for a car no register has", () => {
  assert.equal(notFoundWords([{ name: "DVLA" }, { name: "DVSA" }]), "Neither DVLA nor DVSA has a vehicle with that registration. Check it and add it again.");
  assert.equal(notFoundWords([{ name: "DVLA" }]), "DVLA has no vehicle with that registration. Check it and add it again.");
  assert.equal(notFoundWords([{ name: "A" }, { name: "B" }, { name: "C" }]), "None of A, B or C has a vehicle with that registration. Check it and add it again.");
});

test("Due soon's words for each car renewal: which date it is and the car's label, never the registration", () => {
  const v = vehicle({ assets: { inspection: "a-mot", tax: "a-tax" }, records: { dvla: ves({ fuel: null }) } });
  const kinds = carDueKinds({ vehicles: [v] });
  assert.deepEqual(Object.fromEntries(kinds), { "a-mot": { due_kind: "inspection", label: "Blue Ford" }, "a-tax": { due_kind: "tax", label: "Blue Ford" } });
  for (const k of kinds.values()) assert.ok(!k.label.includes("AA51"));
});

test("a vehicle stored before registers kept their own records: its renewals carried over, read again next", () => {
  const old = { id: "v1", registration: "AB12CDE", added_on: "2026-11-01", fetched_on: "2026-11-10", ves: { make: "FORD" }, mot: null, assets: { mot: "a-mot", tax: "a-tax" } };
  assert.deepEqual(upgradeVehicle(old), { id: "v1", registration: "AB12CDE", country: "GB", added_on: "2026-11-01", fetched_on: null, records: {}, assets: { inspection: "a-mot", tax: "a-tax" }, problem: null });
  const now = vehicle();
  assert.equal(upgradeVehicle(now), now);
  assert.equal(upgradeVehicle({ id: "x" }), null);
});
