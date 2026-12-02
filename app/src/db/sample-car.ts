/**
 * The sample car for sample mode (db/car.ts): a made-up Ford Focus read by DVLA and DVSA, MOT in three weeks with
 * two advisories, tax paid. Records in the vehicle contract's shape (lib/capabilities/vehicle.ts), keyed by each
 * register's storage key. Its Life admin renewals are in sample-memory.ts.
 */
import { addDays } from "../../../lib/dates";
import { milesToKm } from "../../../lib/capabilities/vehicle";
import type { CarVehicle } from "../../../lib/car";

export function sampleVehicle(today: string): CarVehicle {
  const mot = addDays(today, 21);
  const lastTest = addDays(mot, -365);
  return {
    id: "sample-car",
    registration: "LK19OPT",
    country: "GB",
    added_on: addDays(today, -40),
    fetched_on: today,
    records: {
      dvla: {
        make: "FORD",
        model: null,
        colour: "BLUE",
        year: 2019,
        fuel: "PETROL",
        dues: [
          { what: "inspection", on: mot, status: "valid" },
          { what: "tax", on: addDays(today, 143), status: "valid" },
        ],
        tests: null,
        recall: null,
      },
      dvsa_mot: {
        make: "FORD",
        model: "FOCUS",
        colour: "Blue",
        year: null,
        fuel: "Petrol",
        dues: [{ what: "inspection", on: mot, status: null }],
        recall: false,
        tests: [
          {
            date: lastTest,
            passed: true,
            km: milesToKm(41_830),
            notes: [
              { kind: "advisory", text: "Left front tyre worn close to the legal limit or worn on edge" },
              { kind: "advisory", text: "Front brake disc worn, pitted or scored, but not seriously weakened" },
            ],
          },
          { date: addDays(lastTest, -364), passed: true, km: milesToKm(34_120), notes: [] },
          { date: addDays(lastTest, -729), passed: false, km: milesToKm(26_540), notes: [{ kind: "major", text: "Right headlamp not working" }] },
          { date: addDays(lastTest, -728), passed: true, km: milesToKm(26_545), notes: [] },
        ],
      },
    },
    assets: {},
  };
}
