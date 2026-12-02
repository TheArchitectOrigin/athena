// Run: npx tsx --test lib/car-sync.test.ts
// The car sync's renewals: made once, moved when the date moves, archived when the car goes; and what happens with no
// keys. The registers are DVLA and DVSA from the registry, their lookups answering from their own read functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { VehicleLookup } from "./capabilities/vehicle";
import { readVes } from "../sources/dvla/api";
import { readMot } from "../sources/dvsa-mot/api";
import { VES_SAMPLE } from "../sources/dvla/fixtures/ves";
import { MOT_SAMPLE } from "../sources/dvsa-mot/fixtures/mot";
import { addVehicle, CarInputError, MAX_VEHICLES, refreshCars, removeVehicle } from "./car-sync";
import { memoryCar, registersWith } from "./car-sync.fixtures";
import { carCard } from "./car";
import { sampleVehicle } from "../app/src/db/sample-car";

const TODAY = "2026-11-10";
const vesAnswer = (over: Record<string, unknown> = {}): VehicleLookup => ({ ok: readVes({ ...VES_SAMPLE, make: "FORD", colour: "BLUE", taxStatus: "Taxed", taxDueDate: "2027-04-01", motStatus: "Valid", motExpiryDate: "2026-12-01", ...over })! });
const ves = (over: Record<string, unknown> = {}) => async () => vesAnswer(over);
const motAnswer = (): VehicleLookup => ({ ok: readMot(MOT_SAMPLE)! });
const cars = (lookups: Record<string, () => Promise<VehicleLookup>>) => memoryCar(registersWith(lookups));

test("adding a car makes its MOT and tax renewals once, named by the car, never the registration", async () => {
  const car = cars({ dvla: ves() });
  const { id } = await addVehicle("ab12 cde", TODAY, car.ports);
  const v = car.state().vehicles[0];
  assert.equal(v.id, id);
  assert.equal(v.registration, "AB12CDE");
  assert.equal(v.country, "GB");
  assert.deepEqual(car.calls.dvla, ["AB12CDE"]);
  const items = [...car.assets.values()];
  assert.deepEqual(items.map((a) => [a.name, a.renews_on, a.provider, a.source_id]), [["Blue Ford MOT", "2026-12-01", "DVLA", "dvla"], ["Blue Ford tax", "2027-04-01", "DVLA", "dvla"]]);
  assert.deepEqual(items[0].remind_days_before, [30, 7, 0], "Due soon speaks 30 days before, 7 days before and on the day");
  for (const a of items) assert.ok(!a.name.includes("AB12"));
  // Again the same day, and adding the same plate again: no second read, no duplicates.
  await refreshCars(TODAY, car.ports);
  const again = await addVehicle("AB12CDE", TODAY, car.ports);
  assert.equal(again.id, id);
  assert.equal(car.assets.size, 2);
  assert.equal(car.calls.dvla.length, 1, "read once a day");
});

test("a date that moves updates the same renewal and closes that date's nudges", async () => {
  let expiry = "2026-12-01";
  const car = cars({ dvla: async () => vesAnswer({ motExpiryDate: expiry }) });
  await addVehicle("AB12CDE", TODAY, car.ports);
  const motId = car.state().vehicles[0].assets.inspection!;
  expiry = "2027-12-01";
  await refreshCars("2026-11-11", car.ports);
  assert.equal(car.assets.size, 2);
  assert.equal(car.assets.get(motId)!.renews_on, "2027-12-01");
  assert.deepEqual(car.closed, [`due:${motId}:`]);
});

test("SORN archives the tax renewal; a car taken off archives both and closes its nudges", async () => {
  let status = "Taxed";
  const car = cars({ dvla: async () => vesAnswer({ taxStatus: status }) });
  const { id } = await addVehicle("AB12CDE", TODAY, car.ports);
  const { inspection: mot, tax } = car.state().vehicles[0].assets;
  status = "SORN";
  await refreshCars(TODAY, car.ports, { force: true });
  assert.ok(car.assets.get(tax!)!.archived_at);
  assert.equal(car.state().vehicles[0].assets.tax, undefined);
  await removeVehicle(id, car.ports);
  assert.ok(car.assets.get(mot!)!.archived_at);
  assert.deepEqual(car.state().vehicles, []);
  assert.ok(car.closed.includes(`due:${mot}:`) && car.closed.includes(`due:${tax}:`));
  await assert.rejects(removeVehicle(id, car.ports), (e: unknown) => e instanceof CarInputError && e.status === 404);
});

test("a renewal keeps the source that first wrote it: a DVSA key added later doesn't move its switch", async () => {
  let withMot = false;
  const same = vesAnswer({ motExpiryDate: "2026-03-01" });
  const car = cars({ dvla: async () => same, dvsa_mot: async () => (withMot ? motAnswer() : { none: true }) });
  await addVehicle("AB12CDE", TODAY, car.ports);
  const motId = car.state().vehicles[0].assets.inspection!;
  assert.equal(car.assets.get(motId)!.source_id, "dvla");
  withMot = true;
  await refreshCars(TODAY, car.ports, { force: true });
  assert.equal(car.assets.get(motId)!.source_id, "dvla");
  // A car added with DVSA's history, the same MOT date at both, gets its MOT renewal from DVSA.
  const other = cars({ dvla: async () => same, dvsa_mot: async () => motAnswer() });
  await addVehicle("CD34EFG", TODAY, other.ports);
  const a = other.assets.get(other.state().vehicles[0].assets.inspection!)!;
  assert.deepEqual([a.provider, a.source_id], ["DVSA", "dvsa_mot"]);
});

test("an item the owner archived stays archived", async () => {
  let expiry = "2026-12-01";
  const car = cars({ dvla: async () => vesAnswer({ motExpiryDate: expiry }) });
  await addVehicle("AB12CDE", TODAY, car.ports);
  const motId = car.state().vehicles[0].assets.inspection!;
  await car.ports.archiveAsset(motId);
  expiry = "2027-12-01";
  await refreshCars("2026-11-11", car.ports);
  assert.equal(car.assets.get(motId)!.renews_on, "2026-12-01");
  assert.equal(car.assets.size, 2, "tax stays; no new MOT item");
});

test("MOT History alone: the MOT date and its history; no tax renewal", async () => {
  const car = cars({ dvsa_mot: async () => motAnswer() });
  await addVehicle("AA51AAA", TODAY, car.ports);
  assert.deepEqual([...car.assets.values()].map((a) => [a.name, a.renews_on, a.provider]), [["Ford Focus MOT", "2026-03-01", "DVSA"]]);
  const card = carCard(car.state().vehicles[0], TODAY);
  assert.equal(card.advisories.length, 3);
  assert.equal(card.problem, null);
  assert.equal(card.has.tax, false);
});

test("no keys: nothing is sent, the car says how to fix it, nothing errors", async () => {
  const car = cars({});
  await addVehicle("AB12CDE", TODAY, car.ports);
  const v = car.state().vehicles[0];
  assert.equal(v.problem, "Add a DVLA or DVSA key in Sources, under Places and travel, and Athena reads this car.");
  assert.equal(car.assets.size, 0);
  const card = carCard(v, TODAY);
  assert.deepEqual(card.has, { record: false, tax: false, tests: false });
  assert.equal(card.inspection.on, null);
});

test("not found, a failing register, a record outside the contract and bad input", async () => {
  const car = cars({ dvla: async () => ({ notFound: true }), dvsa_mot: async () => ({ notFound: true }) });
  await addVehicle("AB12CDE", TODAY, car.ports);
  assert.equal(car.state().vehicles[0].problem, "Neither DVLA nor DVSA has a vehicle with that registration. Check it and add it again.");
  const flaky = cars({ dvla: ves(), dvsa_mot: async () => ({ error: "DVSA is busy right now." }) });
  await addVehicle("AB12CDE", TODAY, flaky.ports);
  assert.equal(flaky.state().vehicles[0].problem, "DVSA is busy right now.");
  assert.equal(flaky.assets.size, 2, "DVLA's dates still land");
  const thrown = cars({ dvla: ves(), dvsa_mot: async () => Promise.reject(new Error("socket")) });
  await addVehicle("AB12CDE", TODAY, thrown.ports);
  assert.equal(thrown.state().vehicles[0].problem, "DVSA didn't answer.");
  const odd = cars({ dvla: async () => ({ ok: { make: "FORD", dues: "soon" } as never }) });
  await addVehicle("AB12CDE", TODAY, odd.ports);
  assert.equal(odd.state().vehicles[0].problem, "DVLA answered with something Athena couldn't read.");
  assert.deepEqual(odd.state().vehicles[0].records, {});
  await assert.rejects(addVehicle("hello", TODAY, car.ports), /doesn't look like a registration/);
  const full = cars({ dvla: ves() });
  for (let i = 0; i < MAX_VEHICLES; i++) await addVehicle(`AB${10 + i}CDE`, TODAY, full.ports);
  await assert.rejects(addVehicle("ZZ99ZZZ", TODAY, full.ports), /up to 6 vehicles/);
});

test("the sample car: MOT in three weeks, two advisories, tax paid, the same mileage as before", () => {
  const card = carCard(sampleVehicle(TODAY), TODAY);
  assert.equal(card.inspection.days, 21);
  assert.equal(card.advisories.length, 2);
  assert.equal(card.tax.status, "valid");
  assert.ok(card.tax.days! > 30);
  assert.equal(card.last_test!.distance, 41_830);
  assert.equal(card.per_year, 7700);
  assert.equal(card.label, "Ford Focus");
});
