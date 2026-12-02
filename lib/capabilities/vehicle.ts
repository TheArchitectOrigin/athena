/**
 * The vehicle capability: what one register knows about one vehicle (VehicleRecord), the checks every record passes
 * before it's kept (checkVehicleRecord), how records from several registers become one (mergeRecords), and how a
 * register's plates are written. Pure: the app, the server and the contract kit (vehicle.test-kit.ts) all read it.
 * The car sync and its storage are lib/car-sync.ts and lib/car-store.ts; the card is lib/car.ts.
 *
 * Registers. A vehicle register is a source whose manifest lists `vehicle` under capabilities with its country, the
 * name renewals show, and its plate rules (VehicleCapability), and whose server module implements
 * VehicleImplementation: the credentials it reads from the account and one lookup by registration. Its due dates
 * (an inspection, tax, insurance) are its manifest's `dues`. The car sync asks every register of a vehicle's country
 * that has a key, and merges what comes back.
 *
 * Units: distances in km. Display converts by the register's country (distanceUnit) until the region work reads the
 * owner's own.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { storageKeyOf, type DueKind, type SourceManifest } from "../sources/types";

// ---------- The record ----------

/** The dated obligations a register can know about. Each is a `dues` key in its manifest. */
export const DUE_WHATS = ["inspection", "tax", "insurance"] as const;
export type DueWhat = (typeof DUE_WHATS)[number];

/**
 * Where a due stands, in the register's own terms mapped to these: valid (in date), lapsed (ran out), off_road
 * (declared off the road, so nothing is due) and not_for_road (not taxed or insured for the road, with no declaration).
 */
export const DUE_STATUSES = ["valid", "lapsed", "off_road", "not_for_road"] as const;
export type DueStatus = (typeof DUE_STATUSES)[number];

export interface VehicleDue {
  what: DueWhat;
  /** YYYY-MM-DD. Null when nothing is due (off the road) or the register has no date. */
  on: string | null;
  /** Null when the register doesn't say. */
  status: DueStatus | null;
}

export const NOTE_KINDS = ["advisory", "minor", "major", "dangerous", "other"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** Something the tester wrote, in plain words (the register rewrites its own codes and jargon). */
export interface VehicleNote {
  kind: NoteKind;
  text: string;
}

export interface VehicleTest {
  /** The day it was done, YYYY-MM-DD. */
  date: string;
  passed: boolean;
  /** The odometer reading in km, or null when it wasn't read. */
  km: number | null;
  notes: VehicleNote[];
}

export interface VehicleRecord {
  make: string | null;
  model: string | null;
  colour: string | null;
  year: number | null;
  fuel: string | null;
  /** Only the dues this register knows about; one entry per kind. */
  dues: VehicleDue[];
  /** Inspections, newest first. Null when the register keeps no test history. */
  tests: VehicleTest[] | null;
  /** true: a safety recall is outstanding. Null when the register doesn't say. */
  recall: boolean | null;
}

/** What a lookup answered. `none`: the register has no key, so its last record is kept as it is. */
export type VehicleLookup = { ok: VehicleRecord } | { notFound: true } | { error: string } | { none: true };

// ---------- The manifest ----------

/**
 * How a register's plates are written. Registrations are stored as capital letters and digits only; these say which
 * of those can be a plate and how to show one.
 */
export interface PlateRules {
  min: number;
  max: number;
  /** Every plate has a letter and a digit. */
  mixed: boolean;
  /** Plates shown with spaces: a pattern on the stored form and where to break it ("^[A-Z]{2}\\d{2}[A-Z]{3}$", [4]). Others show as stored. */
  show: Array<{ pattern: string; breaks: number[]; sep?: string }>;
  /** A made-up plate for hints: "AB12 CDE". */
  example: string;
}

/** What a register's manifest says under capabilities.vehicle. */
export interface VehicleCapability {
  /** ISO 3166-1 alpha-2: "GB". */
  country: string;
  /** Short name for renewals and messages: "DVLA". */
  name: string;
  plate: PlateRules;
  /** It keeps inspection history (tests, readings, notes). */
  tests?: boolean;
}

/** What's wrong with a manifest's capabilities.vehicle, in words; empty when it's right. */
export function vehicleCapabilityProblems(raw: unknown): string[] {
  const c = raw && typeof raw === "object" ? (raw as Partial<VehicleCapability>) : null;
  if (!c) return ["capabilities.vehicle is missing"];
  const out: string[] = [];
  if (typeof c.country !== "string" || !/^[A-Z]{2}$/.test(c.country)) out.push("country is a two-letter code");
  if (typeof c.name !== "string" || !c.name.trim()) out.push("name is the register's short name");
  const p = c.plate;
  if (!p || typeof p !== "object") out.push("plate rules are missing");
  else {
    if (!(Number.isInteger(p.min) && Number.isInteger(p.max) && p.min >= 1 && p.max >= p.min && p.max <= 12)) out.push("plate min and max are 1 to 12");
    if (!Array.isArray(p.show)) out.push("plate.show is a list");
    else
      for (const s of p.show) {
        try {
          new RegExp(s.pattern);
        } catch {
          out.push(`plate.show pattern ${s.pattern} isn't a pattern`);
        }
        if (!Array.isArray(s.breaks) || !s.breaks.every((b) => Number.isInteger(b) && b > 0)) out.push("plate.show breaks are positions");
      }
    if (typeof p.example !== "string" || normalisePlate(p, p.example) === null) out.push("plate.example is a plate its own rules accept");
  }
  return out;
}

/** " ab12 cde " → "AB12CDE". Null when it can't be a plate under these rules. */
export function normalisePlate(rules: PlateRules, raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const r = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (r.length < rules.min || r.length > rules.max) return null;
  if (rules.mixed && !(/[A-Z]/.test(r) && /[0-9]/.test(r))) return null;
  return r;
}

/** "AB12CDE" → "AB12 CDE", by the first rule whose pattern fits; anything else as it is. */
export function showPlate(rules: PlateRules, reg: string): string {
  const rule = rules.show.find((s) => new RegExp(s.pattern).test(reg));
  if (!rule) return reg;
  const parts: string[] = [];
  let at = 0;
  for (const b of rule.breaks) parts.push(reg.slice(at, (at = b)));
  parts.push(reg.slice(at));
  return parts.filter(Boolean).join(rule.sep ?? " ");
}

// ---------- The registers, from the manifests ----------

export interface VehicleRegisterInfo {
  /** The provider id ("dvsa-mot"). */
  id: string;
  /** The storage key ("dvsa_mot"): records, renewals' source_id. */
  source: string;
  /** The directory's name ("DVSA MOT history"). */
  label: string;
  /** The short name ("DVSA"). */
  name: string;
  order: number;
  country: string;
  plate: PlateRules;
  tests: boolean;
  dues: Partial<Record<DueWhat, DueKind>>;
}

/** Every register a set of manifests declares, in directory order. */
export function vehicleRegistersOf(manifests: ReadonlyArray<Pick<SourceManifest, "id" | "label" | "order" | "capabilities" | "dues">>): VehicleRegisterInfo[] {
  return manifests
    .filter((m) => m.capabilities.vehicle)
    .map((m) => {
      const c = m.capabilities.vehicle as unknown as VehicleCapability;
      return { id: m.id, source: storageKeyOf(m.id), label: m.label, name: c.name, order: m.order, country: c.country, plate: c.plate, tests: !!c.tests, dues: (m.dues ?? {}) as Partial<Record<DueWhat, DueKind>> };
    })
    .sort((a, b) => a.order - b.order);
}

export const VEHICLE_REGISTERS: readonly VehicleRegisterInfo[] = vehicleRegistersOf(SOURCE_MANIFESTS);

/** The registers for a country, in directory order. */
export const registersIn = (country: string, all: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS) => all.filter((r) => r.country === country);

/** A register by storage key. */
export const registerOf = (source: string, all: readonly VehicleRegisterInfo[] = VEHICLE_REGISTERS) => all.find((r) => r.source === source);

/** "A", "A or B", "A, B or C". */
export function orList(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

// ---------- Checking a record ----------

/** A record a register sent that doesn't fit the contract. */
export class VehicleRecordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VehicleRecordError";
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
const is = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** What every record passes before it's kept: the contract's shape, nothing more. Throws VehicleRecordError. */
export function checkVehicleRecord(raw: unknown): VehicleRecord {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r) throw new VehicleRecordError("a record is an object");
  const year = r.year === null || r.year === undefined ? null : r.year;
  if (year !== null && !(Number.isInteger(year) && (year as number) >= 1880 && (year as number) <= 2200)) throw new VehicleRecordError("year is a whole year");
  if (!Array.isArray(r.dues)) throw new VehicleRecordError("dues is a list");
  const dues: VehicleDue[] = [];
  for (const d of r.dues as Array<Record<string, unknown>>) {
    if (!is(DUE_WHATS, d?.what)) throw new VehicleRecordError(`due ${String(d?.what)} isn't one of ${DUE_WHATS.join(", ")}`);
    if (dues.some((x) => x.what === d.what)) throw new VehicleRecordError(`one ${d.what} due per record`);
    if (d.on !== null && !(typeof d.on === "string" && DATE.test(d.on))) throw new VehicleRecordError(`${d.what}: on is YYYY-MM-DD or null`);
    if (d.status !== null && !is(DUE_STATUSES, d.status)) throw new VehicleRecordError(`${d.what}: status ${String(d.status)} isn't one of ${DUE_STATUSES.join(", ")}`);
    dues.push({ what: d.what, on: d.on as string | null, status: d.status as DueStatus | null });
  }
  let tests: VehicleTest[] | null = null;
  if (r.tests !== null) {
    if (!Array.isArray(r.tests)) throw new VehicleRecordError("tests is a list or null");
    tests = (r.tests as Array<Record<string, unknown>>).map((t) => {
      if (!(typeof t?.date === "string" && DATE.test(t.date))) throw new VehicleRecordError("a test's date is YYYY-MM-DD");
      if (typeof t.passed !== "boolean") throw new VehicleRecordError("a test passed or didn't");
      if (t.km !== null && !(typeof t.km === "number" && Number.isInteger(t.km) && t.km >= 0 && t.km < 5_000_000)) throw new VehicleRecordError("km is a whole number or null");
      if (!Array.isArray(t.notes)) throw new VehicleRecordError("a test's notes are a list");
      const notes = (t.notes as Array<Record<string, unknown>>).map((n) => {
        if (!is(NOTE_KINDS, n?.kind) || typeof n.text !== "string" || !n.text.trim()) throw new VehicleRecordError("a note has a kind and words");
        return { kind: n.kind, text: n.text.trim() };
      });
      return { date: t.date, passed: t.passed, km: t.km as number | null, notes };
    });
    for (let i = 1; i < tests.length; i++) if (tests[i - 1].date < tests[i].date) throw new VehicleRecordError("tests are newest first");
  }
  if (r.recall !== null && typeof r.recall !== "boolean") throw new VehicleRecordError("recall is true, false or null");
  return { make: text(r.make), model: text(r.model), colour: text(r.colour), year: year as number | null, fuel: text(r.fuel), dues, tests, recall: r.recall as boolean | null };
}

// ---------- Several registers, one vehicle ----------

export interface MergedDue extends VehicleDue {
  /** The register whose date this is, by storage key; null when none had a date or a status. */
  source: string | null;
}

export interface MergedVehicle extends Omit<VehicleRecord, "dues"> {
  dues: Partial<Record<DueWhat, MergedDue>>;
  /** The registers that sent a record, by storage key. */
  sources: string[];
}

/**
 * Records from a vehicle's registers, in directory order, as one. A field comes from the first register that has
 * it. A due's date is the latest any register gives, since a renewal that one register has seen and another hasn't
 * yet is still a renewal; on a tie it's credited to a register that keeps the test history behind it. Tests from
 * every register, newest first, once each. A recall counts if any register reports one.
 */
export function mergeRecords(records: ReadonlyArray<{ source: string; record: VehicleRecord; tests?: boolean }>): MergedVehicle {
  const first = <K extends "make" | "model" | "colour" | "year" | "fuel">(k: K) => records.map((r) => r.record[k]).find((v) => v !== null && v !== undefined) ?? null;
  const dues: MergedVehicle["dues"] = {};
  for (const what of DUE_WHATS) {
    const seen = records.flatMap((r) => r.record.dues.filter((d) => d.what === what).map((d) => ({ ...d, source: r.source, tests: !!r.tests })));
    if (!seen.length) continue;
    const dated = seen.filter((d) => d.on).sort((a, b) => b.on!.localeCompare(a.on!) || Number(b.tests) - Number(a.tests));
    const pick = dated[0] ?? seen.find((d) => d.status) ?? seen[0];
    dues[what] = { what, on: pick.on, status: pick.status ?? seen.find((d) => d.status)?.status ?? null, source: pick.on || pick.status ? pick.source : null };
  }
  const anyTests = records.some((r) => r.record.tests);
  const tests = anyTests
    ? [...new Map(records.flatMap((r) => r.record.tests ?? []).map((t) => [`${t.date}|${t.passed}|${t.km}`, t])).values()].sort((a, b) => b.date.localeCompare(a.date))
    : null;
  const recalls = records.map((r) => r.record.recall);
  return {
    make: first("make"),
    model: first("model"),
    colour: first("colour"),
    year: first("year"),
    fuel: first("fuel"),
    dues,
    tests,
    recall: recalls.includes(true) ? true : recalls.includes(false) ? false : null,
    sources: records.map((r) => r.source),
  };
}

// ---------- Units ----------

/** Countries whose roads are signed in miles. */
const MILES = new Set(["GB", "US", "LR", "MM"]);
export type DistanceUnit = "mi" | "km";
/** The unit a vehicle's distances are shown in, from its register's country, until the region work reads the owner's. */
export const distanceUnit = (country: string): DistanceUnit => (MILES.has(country) ? "mi" : "km");
export const KM_PER_MILE = 1.609344;
/** km → the unit, rounded to a whole number. */
export const fromKm = (km: number, unit: DistanceUnit): number => Math.round(unit === "mi" ? km / KM_PER_MILE : km);
/** A reading in miles → km, rounded. Whole km keep a whole-mile reading exact both ways. */
export const milesToKm = (miles: number): number => Math.round(miles * KM_PER_MILE);

// ---------- The server half's shape (vehicle.server.ts adds it to CapabilityImplementations) ----------

/** The secrets a register's account holds, as lib/connectors.ts keeps them. */
export interface VehicleSecrets {
  token?: string;
  ownClient?: { client_id: string; client_secret?: string };
  tokenUrl?: string;
}

/**
 * A register's implementation. `credentials` picks what `lookup` needs out of an account's secrets, or null when
 * they're incomplete. `lookup` sends one registration (normalised by the manifest's plate rules) and answers in the
 * contract: a record, not found, or an error in the owner's words. It never throws for a refusal or a busy service,
 * and never puts the registration in a log line or an error.
 */
export interface VehicleImplementation<K = unknown> {
  credentials(secrets: VehicleSecrets): K | null;
  lookup(registration: string, credentials: K): Promise<VehicleLookup>;
}

/** Types a register's implementation against its own credentials, for the registry's list of any. */
export const vehicleImplementation = <K>(impl: VehicleImplementation<K>): VehicleImplementation => impl as VehicleImplementation;
