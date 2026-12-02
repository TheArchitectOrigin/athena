/**
 * DVLA's Vehicle Enquiry (VES v1.2.0), read only: POST {VES_URL} with x-api-key and { registrationNumber } in the
 * body (DVLA keeps the registration out of the URL on purpose). 404 is "no such vehicle". Its answer becomes a
 * VehicleRecord (lib/capabilities/vehicle.ts): make, colour, year, fuel, and the MOT and tax dues in the contract's
 * statuses. What leaves Athena: the registration and the key, to this host only.
 */
import type { ConnectorSecrets } from "../../lib/connectors";
import type { DueStatus, VehicleDue, VehicleImplementation, VehicleLookup, VehicleRecord } from "../../lib/capabilities/vehicle.server";
import { busy, call, CarKeyError } from "../_shared/uk-car/http";

export const VES_URL = "https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown): string | null => (typeof v === "string" && DATE.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** taxStatus: "Taxed", "Untaxed", "SORN", "Not Taxed for on Road Use". */
const TAX: Record<string, DueStatus> = { Taxed: "valid", Untaxed: "lapsed", SORN: "off_road", "Not Taxed for on Road Use": "not_for_road" };
/** motStatus: "Valid", "Not valid"; "No details held by DVLA" and "No results returned" say nothing. */
const MOT: Record<string, DueStatus> = { Valid: "valid", "Not valid": "lapsed" };

/** A VES 200 answer → a record. Null when it isn't one (no registrationNumber). A date counts only while it's in date or lapsed. */
export function readVes(raw: unknown): VehicleRecord | null {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!r || typeof r.registrationNumber !== "string") return null;
  const tax = TAX[text(r.taxStatus) ?? ""] ?? null;
  const mot = MOT[text(r.motStatus) ?? ""] ?? null;
  const dated = (s: DueStatus | null) => s === "valid" || s === "lapsed";
  const dues: VehicleDue[] = [
    { what: "inspection", on: dated(mot) ? date(r.motExpiryDate) : null, status: mot },
    { what: "tax", on: dated(tax) ? date(r.taxDueDate) : null, status: tax },
  ];
  return {
    make: text(r.make),
    model: null,
    colour: text(r.colour),
    year: Number.isInteger(r.yearOfManufacture) ? (r.yearOfManufacture as number) : null,
    fuel: text(r.fuelType),
    dues,
    tests: null,
    recall: null,
  };
}

/** One lookup. */
export async function vesLookup(registration: string, key: string | null, f: typeof fetch = fetch): Promise<VehicleLookup> {
  if (!key) return { none: true };
  const res = await call(f, VES_URL, {
    method: "POST",
    headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ registrationNumber: registration }),
  });
  if (!res) return { error: "DVLA didn't answer." };
  if (res.ok) {
    const record = readVes(await res.json().catch(() => null));
    return record ? { ok: record } : { error: "DVLA answered with something Athena couldn't read." };
  }
  if (res.status === 404) return { notFound: true };
  console.error(`Athena car: DVLA answered ${res.status}`);
  if (res.status === 403 || res.status === 401) return { error: "DVLA didn't accept the key. Paste it again in Sources." };
  if (res.status === 400) return { error: "DVLA couldn't read that registration." };
  return { error: busy("DVLA") };
}

/** "Check connection": a registration too short to be real is refused with 400 only once the key is accepted; a bad key gets 403. */
export async function checkDvlaKey(secrets: Pick<ConnectorSecrets, "token">, f: typeof fetch = fetch): Promise<void> {
  const key = secrets.token?.trim() ?? "";
  if (!key) throw new CarKeyError("Paste your DVLA API key.", true);
  const r = await vesLookup("A", key, f);
  if ("error" in r && !/registration/.test(r.error)) throw new CarKeyError(r.error, /key/.test(r.error));
}

export const dvlaVehicle = (f?: typeof fetch): VehicleImplementation<string> => ({
  credentials: (s) => s.token?.trim() || null,
  lookup: (registration, key) => vesLookup(registration, key, f ?? fetch),
});
