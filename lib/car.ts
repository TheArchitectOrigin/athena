/**
 * The owner's car: pure shapes and rules, shared by the server and the app.
 * No I/O here (lib/car-sync.ts runs the sync; netlify/lib/car-api.ts asks the
 * registers).
 *
 * A vehicle keeps one VehicleRecord per register that knows it
 * (lib/capabilities/vehicle.ts), keyed by the register's storage key, and the
 * card and the renewals read them merged. Which registers exist, their plate
 * rules and their words come from the manifests (sources/<id>/).
 *
 * A registration number is personal data: it lives sealed in the `car`
 * settings row (lib/car-store.ts), goes only to the registers, and never
 * into a renewal's name, a push or a log line.
 */
import { daysBetween } from "./dates";
import {
  DUE_WHATS,
  distanceUnit,
  fromKm,
  mergeRecords,
  normalisePlate,
  orList,
  registerOf,
  registersIn,
  showPlate,
  VEHICLE_REGISTERS,
  type DistanceUnit,
  type DueStatus,
  type DueWhat,
  type MergedVehicle,
  type VehicleRecord,
  type VehicleRegisterInfo,
} from "./capabilities/vehicle";

// ---------- registrations ----------

/** The registers a plate could belong to: those whose rules accept it, in directory order. */
export function plateCountry(raw: unknown, registers: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS): { registration: string; country: string } | null {
  for (const r of registers) {
    const registration = normalisePlate(r.plate, raw);
    if (registration) return { registration, country: r.country };
  }
  return null;
}

/** "AB12CDE" → "AB12 CDE", by the plate rules of the vehicle's country. */
export function showRegistration(reg: string, country: string, registers: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS): string {
  const r = registersIn(country, registers)[0];
  return r ? showPlate(r.plate, reg) : reg;
}

/** A made-up plate for hints ("AB12 CDE"): the first register's example. */
export const PLATE_EXAMPLE = VEHICLE_REGISTERS[0]?.plate.example ?? "";

/** What a registration the registers can't read gets. */
export const BAD_PLATE = `That doesn't look like a registration number. Type it as it is on the plate${PLATE_EXAMPLE ? `, like ${PLATE_EXAMPLE}` : ""}.`;

// ---------- a vehicle, as stored ----------

export interface CarVehicle {
  /** Athena's own id: what renewals, nudges and the app use. Never the registration. */
  id: string;
  registration: string;
  /** Where it's registered: which registers are asked. */
  country: string;
  added_on: string;
  /** The day of the last read; the sync reads each vehicle once a day. */
  fetched_on: string | null;
  /** Each register's last answer, by its storage key. */
  records: Record<string, VehicleRecord>;
  /** The Life admin items the sync keeps in step, by what they track. */
  assets: Partial<Record<DueWhat, string>>;
  /** The last read's trouble in the owner's words ("DVLA has no vehicle with that registration."). */
  problem?: string | null;
}

export interface CarState {
  vehicles: CarVehicle[];
}

export const EMPTY_CAR: CarState = { vehicles: [] };

/**
 * A vehicle stored before registers kept records of their own ({ ves, mot }, assets.mot): its renewals carried
 * over, its records left to the next read, which is due now.
 */
export function upgradeVehicle(raw: unknown): CarVehicle | null {
  const v = raw && typeof raw === "object" ? (raw as Partial<CarVehicle> & { assets?: Record<string, string> }) : null;
  if (!v || typeof v.id !== "string" || typeof v.registration !== "string") return null;
  if (v.records && typeof v.country === "string") return v as CarVehicle;
  const assets = v.assets ?? {};
  return {
    id: v.id,
    registration: v.registration,
    country: plateCountry(v.registration)?.country ?? VEHICLE_REGISTERS[0]?.country ?? "",
    added_on: v.added_on ?? "",
    fetched_on: null,
    records: {},
    assets: { ...(assets.mot ? { inspection: assets.mot } : {}), ...(assets.tax ? { tax: assets.tax } : {}) },
    problem: null,
  };
}

/** A vehicle's records as one, its country's registers first in directory order. */
export function mergedOf(v: Pick<CarVehicle, "records" | "country">, registers: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS): MergedVehicle {
  const known = registersIn(v.country, registers).filter((r) => v.records[r.source]);
  const others = Object.keys(v.records).filter((s) => !known.some((r) => r.source === s));
  return mergeRecords([...known.map((r) => ({ source: r.source, record: v.records[r.source], tests: r.tests })), ...others.map((s) => ({ source: s, record: v.records[s] }))]);
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
/** Makes that read wrong in title case. */
const MAKES: Record<string, string> = { BMW: "BMW", MG: "MG", DS: "DS", MINI: "MINI", KIA: "Kia", "MERCEDES-BENZ": "Mercedes-Benz", VOLKSWAGEN: "Volkswagen", VW: "VW" };
const makeName = (m: string) => MAKES[m.toUpperCase()] ?? titleCase(m);

/** "Ford Focus", else "Blue Ford", else "Your car". Never the registration. */
export function vehicleLabel(v: Pick<CarVehicle, "records" | "country">): string {
  const m = mergedOf(v);
  if (m.make && m.model) return `${makeName(m.make)} ${titleCase(m.model)}`;
  if (m.make) return m.colour ? `${titleCase(m.colour)} ${makeName(m.make)}` : makeName(m.make);
  return "Your car";
}

// ---------- renewals in Life admin ----------

export interface WantedRenewal {
  what: DueWhat;
  name: string;
  renews_on: string;
  /** Who it's with, as Life admin shows it: the register's short name. */
  provider: string;
  /** The register that supplied the date, by storage key: set on the renewal once, when it's made. */
  source_id: string;
}

/** The note on each renewal Athena keeps. Says the dates come from the record, not the owner. */
export const RENEWAL_NOTE = "Athena keeps this date in step with the government record once a day.";
/** Due soon speaks 30 days before, 7 days before and on the day (lib/proactive/due.ts); the briefing lists it on each. */
export const RENEWAL_REMIND_DAYS = [30, 7, 0];

/** A due's word in a renewal's name: the register's own for an inspection ("MOT"), else "tax", "insurance". */
const dueWord = (what: DueWhat, source: string, registers: readonly VehicleRegisterInfo[]) => (what === "inspection" ? (registerOf(source, registers)?.dues.inspection?.label ?? "inspection") : what);

/** The renewals a vehicle should have: "Ford Focus MOT", "Ford Focus tax". */
export function wantedRenewals(v: CarVehicle, label = vehicleLabel(v), registers: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS): WantedRenewal[] {
  const m = mergedOf(v, registers);
  const out: WantedRenewal[] = [];
  for (const what of DUE_WHATS) {
    const d = m.dues[what];
    if (!d?.on || !d.source) continue;
    out.push({ what, name: `${label} ${dueWord(what, d.source, registers)}`, renews_on: d.on, provider: registerOf(d.source, registers)?.name ?? d.source, source_id: d.source });
  }
  return out;
}

/** Two cars with the same label get the start of their registration, so their renewals can be told apart. */
export function vehicleLabels(vehicles: CarVehicle[]): Map<string, string> {
  const base = vehicles.map((v) => vehicleLabel(v));
  return new Map(vehicles.map((v, i) => [v.id, base.filter((b) => b === base[i]).length > 1 ? `${base[i]} (${v.registration.slice(0, 4)})` : base[i]]));
}

// ---------- the vehicle card ----------

export interface DueLine {
  /** YYYY-MM-DD, or null when nothing says. */
  on: string | null;
  /** Negative once it has passed. */
  days: number | null;
  status: DueStatus | null;
}

export interface CarCard {
  id: string;
  registration: string;
  /** The registration as it's written on the plate ("AB12 CDE"). */
  plate: string;
  label: string;
  make: string | null;
  model: string | null;
  colour: string | null;
  year: number | null;
  fuel: string | null;
  /** The register's word for the inspection ("MOT"), else "inspection". */
  inspection_word: string;
  inspection: DueLine;
  tax: DueLine;
  /** Distances below are in this unit, from the vehicle's country. */
  unit: DistanceUnit;
  last_test: { date: string; passed: boolean; distance: number | null } | null;
  /** Readings, oldest first, for the trend line. */
  readings: Array<{ date: string; distance: number }>;
  /** Distance a year from the first reading to the last, when there are two a year or more apart. */
  per_year: number | null;
  /** From the latest test: advisories and minor defects, in plain words. */
  advisories: string[];
  recall: boolean;
  fetched_on: string | null;
  problem: string | null;
  /** What the registers sent: any record, a tax due, test history. */
  has: { record: boolean; tax: boolean; tests: boolean };
  /** A register that would add what's missing, by name: the tax date (its short name), test history (its directory name). */
  offer: { tax: string | null; tests: string | null };
}

const NONE: DueLine = { on: null, days: null, status: null };

export function carCard(v: CarVehicle, today: string, label = vehicleLabel(v), registers: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS): CarCard {
  const m = mergedOf(v, registers);
  const unit = distanceUnit(v.country);
  const line = (what: DueWhat): DueLine => {
    const d = m.dues[what];
    return d ? { on: d.on, days: d.on ? daysBetween(today, d.on) : null, status: d.status } : NONE;
  };
  const latest = m.tests?.[0] ?? null;
  const readings = (m.tests ?? [])
    .filter((t): t is typeof t & { km: number } => t.km !== null)
    .map((t) => ({ date: t.date, distance: fromKm(t.km, unit) }))
    .reverse();
  const first = readings[0];
  const last = readings[readings.length - 1];
  const span = first && last ? daysBetween(first.date, last.date) : 0;
  const perYear = span >= 330 && last.distance >= first.distance ? Math.round(((last.distance - first.distance) / span) * 365.25 / 100) * 100 : null;
  const country = registersIn(v.country, registers);
  const inspectionFrom = registerOf(m.dues.inspection?.source ?? "", registers) ?? country.find((r) => r.dues.inspection);
  return {
    id: v.id,
    registration: v.registration,
    plate: showRegistration(v.registration, v.country, registers),
    label,
    make: m.make,
    model: m.model,
    colour: m.colour,
    year: m.year,
    fuel: m.fuel,
    inspection_word: inspectionFrom?.dues.inspection?.label ?? "inspection",
    inspection: line("inspection"),
    tax: line("tax"),
    unit,
    last_test: latest ? { date: latest.date, passed: latest.passed, distance: latest.km === null ? null : fromKm(latest.km, unit) } : null,
    readings,
    per_year: perYear,
    advisories: [...new Set((latest?.notes ?? []).filter((n) => n.kind === "advisory" || n.kind === "minor").map((n) => n.text))],
    recall: m.recall === true,
    fetched_on: v.fetched_on,
    problem: v.problem ?? null,
    has: { record: m.sources.length > 0, tax: !!m.dues.tax, tests: m.tests !== null },
    offer: { tax: country.find((r) => r.dues.tax)?.name ?? null, tests: country.find((r) => r.tests)?.label ?? null },
  };
}

// ---------- the registers in words ----------

/** "Add a DVLA or DVSA key", from the registers' short names. */
export const addKeyWords = (registers: readonly Pick<VehicleRegisterInfo, "name">[]) => `Add a ${orList(registers.map((r) => r.name))} key`;

/** When every register that answered had no such vehicle: "Neither DVLA nor DVSA has a vehicle with that registration." */
export function notFoundWords(registers: readonly Pick<VehicleRegisterInfo, "name">[]): string {
  const names = registers.map((r) => r.name);
  const who =
    names.length === 1
      ? `${names[0]} has no vehicle`
      : names.length === 2
        ? `Neither ${names[0]} nor ${names[1]} has a vehicle`
        : `None of ${orList(names)} has a vehicle`;
  return `${who} with that registration. Check it and add it again.`;
}

// ---------- Due soon (lib/proactive/due.ts) ----------

/** Each car renewal's asset id → which date it is (the register's due kind) and the car's label, for Due soon's words. Never the registration. */
export function carDueKinds(state: CarState): Map<string, { due_kind: string; label: string }> {
  const labels = vehicleLabels(state.vehicles);
  const out = new Map<string, { due_kind: string; label: string }>();
  for (const v of state.vehicles) for (const what of DUE_WHATS) if (v.assets[what]) out.set(v.assets[what]!, { due_kind: what, label: labels.get(v.id)! });
  return out;
}
