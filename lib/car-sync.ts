/**
 * The car sync: reads each vehicle once a day from every vehicle register of
 * its country that has a key (lib/capabilities/vehicle.ts; DVLA and DVSA for
 * a GB car), and keeps its Life admin renewals in step ("Ford Focus MOT",
 * "Ford Focus tax").
 *
 * Every side effect goes through a port (CarPorts), so the same code runs
 * against the database (lib/car-store.ts carPorts) and in tests. Renewals
 * are ordinary `assets` rows (kind 'vehicle'); the sync remembers which
 * asset tracks what on the vehicle (CarVehicle.assets), so it never makes a
 * second one. A date that moves updates the asset and closes that date's
 * nudges; a vehicle taken off, or a date that no longer applies (off the road),
 * archives its asset. Archived, never deleted, like the rest of Athena.
 */
import { checkVehicleRecord, DUE_WHATS, registersIn, type VehicleLookup, type VehicleRegisterInfo } from "./capabilities/vehicle";
import { addKeyWords, BAD_PLATE, notFoundWords, plateCountry, RENEWAL_NOTE, RENEWAL_REMIND_DAYS, vehicleLabels, wantedRenewals, type CarState, type CarVehicle } from "./car";
import { dueKeyPrefix } from "./proactive/due-keys";

/** A register the sync can ask: what its manifest says, and a lookup with its key already read (none without one). */
export interface CarRegister extends VehicleRegisterInfo {
  /** It has a key: lookup asks the register. Without one, lookup answers { none: true }. */
  ready: boolean;
  lookup(registration: string): Promise<VehicleLookup>;
}

export interface CarAsset {
  id: string;
  name: string;
  renews_on: string | null;
  archived_at: string | null;
}

export interface CarPorts {
  load(): Promise<CarState>;
  save(state: CarState): Promise<void>;
  /** Every register, in directory order (netlify/lib/car-api.ts vehicleRegisters). */
  registers: CarRegister[];
  getAsset(id: string): Promise<CarAsset | null>;
  /** source_id is set here once: a renewal keeps the source that first wrote it, so its switch never moves. */
  createAsset(input: { name: string; renews_on: string; provider: string; notes: string; remind_days_before: number[]; source_id: string }): Promise<{ id: string }>;
  updateAsset(id: string, patch: { name?: string; renews_on?: string }): Promise<void>;
  archiveAsset(id: string): Promise<void>;
  /** Close the live nudges whose key starts with this (lib/proactive/store.ts). */
  closeNudges(prefix: string): Promise<void>;
  newId(): string;
}

export const MAX_VEHICLES = 6;

export class CarInputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "CarInputError";
  }
}

/**
 * One vehicle, read from every register of its country. A register with no key keeps what it had; one that fails
 * keeps it too, and says so. A record that doesn't fit the contract is refused, and said so, like a failure.
 */
async function readVehicle(v: CarVehicle, ports: CarPorts, today: string): Promise<CarVehicle> {
  const registers = registersIn(v.country, ports.registers) as CarRegister[];
  const answers = await Promise.all(registers.map((r) => r.lookup(v.registration).catch((): VehicleLookup => ({ error: `${r.name} didn't answer.` }))));
  const next: CarVehicle = { ...v, records: { ...v.records }, assets: { ...v.assets } };
  const problems: string[] = [];
  registers.forEach((r, i) => {
    const a = answers[i];
    if ("ok" in a) {
      try {
        next.records[r.source] = checkVehicleRecord(a.ok);
      } catch {
        problems.push(`${r.name} answered with something Athena couldn't read.`);
      }
    } else if ("error" in a) problems.push(a.error);
    else if ("notFound" in a) delete next.records[r.source];
  });
  if (answers.some((a) => "notFound" in a) && answers.every((a) => "notFound" in a || "none" in a)) problems.push(notFoundWords(registers));
  if (answers.every((a) => "none" in a)) problems.push(`${addKeyWords(registers)} in Sources, under Places and travel, and Athena reads this car.`);
  next.problem = problems.length ? problems.join(" ") : null;
  // Tried today, whatever came back: the next read is tomorrow's, or Check again. Daily, so a busy API isn't asked every 5 minutes.
  next.fetched_on = today;
  return next;
}

/** Keep one vehicle's renewals in step with its dates. Returns the vehicle with its asset ids. */
export async function syncRenewals(v: CarVehicle, label: string, ports: CarPorts): Promise<CarVehicle> {
  const wanted = new Map(wantedRenewals(v, label, ports.registers).map((r) => [r.what, r]));
  const assets = { ...v.assets };
  for (const what of DUE_WHATS) {
    const want = wanted.get(what);
    const id = assets[what];
    const have = id ? await ports.getAsset(id) : null;
    if (!want) {
      // Off the road, or no date any more: the renewal goes, and so do its nudges.
      if (have && !have.archived_at) await ports.archiveAsset(have.id);
      if (id) await ports.closeNudges(dueKeyPrefix(id));
      delete assets[what];
      continue;
    }
    if (!have) {
      // New, or the row is gone: make it once and remember it.
      assets[what] = (await ports.createAsset({ name: want.name, renews_on: want.renews_on, provider: want.provider, notes: RENEWAL_NOTE, remind_days_before: RENEWAL_REMIND_DAYS, source_id: want.source_id })).id;
      continue;
    }
    // An item the owner archived stays archived: Athena doesn't bring it back.
    if (have.archived_at) continue;
    const patch: { name?: string; renews_on?: string } = {};
    if (have.renews_on !== want.renews_on) patch.renews_on = want.renews_on;
    if (have.name !== want.name) patch.name = want.name;
    if (Object.keys(patch).length) await ports.updateAsset(have.id, patch);
    // Renewed (the date moved): what was said about the old date goes quiet.
    if (patch.renews_on) await ports.closeNudges(dueKeyPrefix(have.id));
  }
  return { ...v, assets };
}

/** Read vehicles not read today (or every one, with `force`), then keep every renewal in step. */
export async function refreshCars(today: string, ports: CarPorts, opts: { force?: boolean; only?: string } = {}): Promise<CarState> {
  const state = await ports.load();
  const read: CarVehicle[] = [];
  for (const v of state.vehicles) {
    const due = opts.only ? v.id === opts.only : opts.force || v.fetched_on !== today;
    read.push(due ? await readVehicle(v, ports, today) : v);
  }
  const labels = vehicleLabels(read);
  const synced: CarVehicle[] = [];
  for (const v of read) synced.push(await syncRenewals(v, labels.get(v.id)!, ports));
  const next = { vehicles: synced };
  await ports.save(next);
  return next;
}

/** Add a registration and read it at once. The same registration twice is the same car. */
export async function addVehicle(raw: unknown, today: string, ports: CarPorts): Promise<{ state: CarState; id: string }> {
  const plate = plateCountry(raw, ports.registers);
  if (!plate) throw new CarInputError(BAD_PLATE);
  const { registration, country } = plate;
  const state = await ports.load();
  const same = state.vehicles.find((v) => v.registration === registration);
  if (same) return { state, id: same.id };
  if (state.vehicles.length >= MAX_VEHICLES) throw new CarInputError(`Athena keeps up to ${MAX_VEHICLES} vehicles. Take one off first.`);
  const v: CarVehicle = { id: ports.newId(), registration, country, added_on: today, fetched_on: null, records: {}, assets: {} };
  await ports.save({ vehicles: [...state.vehicles, v] });
  return { state: await refreshCars(today, ports, { only: v.id }), id: v.id };
}

/** Take a vehicle off: its renewals are archived and its nudges closed. Its registration is gone from Athena. */
export async function removeVehicle(id: string, ports: CarPorts): Promise<CarState> {
  const state = await ports.load();
  const v = state.vehicles.find((x) => x.id === id);
  if (!v) throw new CarInputError("That vehicle isn't in Athena.", 404);
  for (const assetId of Object.values(v.assets)) {
    const a = assetId ? await ports.getAsset(assetId) : null;
    if (a && !a.archived_at) await ports.archiveAsset(a.id);
    if (assetId) await ports.closeNudges(dueKeyPrefix(assetId));
  }
  const next = { vehicles: state.vehicles.filter((x) => x.id !== id) };
  await ports.save(next);
  return next;
}

/** Read once a day: is any vehicle not yet read today? */
export const carsDue = (state: CarState, today: string) => state.vehicles.some((v) => v.fetched_on !== today);
