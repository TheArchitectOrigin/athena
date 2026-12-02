/**
 * DVSA's MOT History (OpenAPI 1.0.0), read only: a client-credentials token from Microsoft Entra (the token URL DVSA
 * emails, scope https://tapi.dvsa.gov.uk/.default), then GET {MOT_URL}/{registration} with Authorization: Bearer and
 * X-API-Key. The token is held in memory until a minute before it expires. Its answer (VehicleWithMotResponse, or
 * NewRegVehicleResponse for a car too new for an MOT) becomes a VehicleRecord (lib/capabilities/vehicle.ts): each
 * test with its reading in km and DVSA's notes in plain words, and the MOT due. What leaves Athena: the registration,
 * to history.mot.api.gov.uk only, and the client and key.
 */
import type { ConnectorSecrets } from "../../lib/connectors";
import { milesToKm } from "../../lib/capabilities/vehicle";
import type { VehicleImplementation, VehicleLookup, VehicleNote, VehicleRecord, VehicleTest } from "../../lib/capabilities/vehicle.server";
import { busy, call, CarKeyError } from "../_shared/uk-car/http";

export const MOT_URL = "https://history.mot.api.gov.uk/v1/trade/vehicles/registration";
export const MOT_SCOPE = "https://tapi.dvsa.gov.uk/.default";
/** DVSA's token URL is Microsoft Entra's, for DVSA's tenant: https://login.microsoftonline.com/<tenant>/oauth2/v2.0/token. */
export const MOT_TOKEN_URL = /^https:\/\/login\.microsoftonline\.com\/[A-Za-z0-9.-]{1,80}\/oauth2\/v2\.0\/token$/;

export interface DvsaCreds {
  client_id: string;
  client_secret: string;
  api_key: string;
  token_url: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown): string | null => (typeof v === "string" && DATE.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** "Nearside front tyre worn close to legal limit/worn on edge (5.2.3 (e))" → "Left front tyre worn close to the legal limit or worn on edge". */
export function plainAdvisory(raw: string): string {
  let s = raw
    .replace(/\s*\((?:\d+(?:\.\d+)*\s*(?:\([a-z]+\)\s*)*(?:\([ivx]+\)\s*)*)\)\s*/gi, " ")
    .replace(/\bnearside\b/gi, "left")
    .replace(/\boffside\b/gi, "right")
    .replace(/\bn\/s\b/gi, "left")
    .replace(/\bo\/s\b/gi, "right")
    // DVSA joins alternatives with a slash ("worn close to legal limit/worn on edge"): say "or".
    .replace(/(\w)\s*\/\s*(?=\w)/g, "$1 or ")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/close to legal limit/i, "close to the legal limit");
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : raw;
}

/** DVSA's defect types: ADVISORY, MINOR, MAJOR, DANGEROUS, FAIL (before May 2018), and three it writes itself. */
const KIND: Record<string, VehicleNote["kind"]> = { ADVISORY: "advisory", MINOR: "minor", MAJOR: "major", FAIL: "major", DANGEROUS: "dangerous" };

/** A MOT History 200 answer (either shape) → a record. Null when it isn't one. */
export function readMot(raw: unknown): VehicleRecord | null {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!r || typeof r.hasOutstandingRecall !== "string") return null;
  const tests: Array<VehicleTest & { expiry: string | null }> = [];
  for (const t of Array.isArray(r.motTests) ? (r.motTests as Array<Record<string, unknown>>) : []) {
    const day = date(t?.completedDate);
    if (!day || (t.testResult !== "PASSED" && t.testResult !== "FAILED")) continue;
    const n = typeof t.odometerValue === "string" ? Number(t.odometerValue) : NaN;
    const read = t.odometerResultType === "READ" && Number.isFinite(n) && n > 0;
    tests.push({
      date: day,
      passed: t.testResult === "PASSED",
      expiry: date(t.expiryDate),
      km: read ? (t.odometerUnit === "KM" ? Math.round(n) : milesToKm(n)) : null,
      notes: (Array.isArray(t.defects) ? (t.defects as Array<Record<string, unknown>>) : [])
        .filter((d) => text(d?.text))
        .map((d) => ({ kind: d.dangerous === true ? "dangerous" : (KIND[text(d.type) ?? ""] ?? "other"), text: plainAdvisory(text(d.text)!) })),
    });
  }
  tests.sort((a, b) => b.date.localeCompare(a.date));
  // The MOT runs out on the latest pass's expiry; a car too new for one has its first due date instead.
  const passed = tests.filter((t) => t.passed && t.expiry).map((t) => t.expiry!).sort();
  const due = tests.length ? (passed.pop() ?? null) : date(r.motTestDueDate);
  const recall = r.hasOutstandingRecall === "Yes" ? true : r.hasOutstandingRecall === "No" ? false : null;
  return {
    make: text(r.make),
    model: text(r.model),
    colour: text(r.primaryColour),
    year: null,
    fuel: text(r.fuelType),
    dues: [{ what: "inspection", on: due, status: null }],
    tests: tests.map(({ expiry: _e, ...t }) => t),
    recall,
  };
}

let motToken: { for: string; token: string; until: number } | null = null;

/** For tests. */
export function clearMotToken(): void {
  motToken = null;
}

async function dvsaToken(c: DvsaCreds, f: typeof fetch, now: number): Promise<string | { error: string }> {
  if (motToken && motToken.for === c.client_id && motToken.until > now) return motToken.token;
  if (!MOT_TOKEN_URL.test(c.token_url)) return { error: "The DVSA token URL doesn't look like the one DVSA sent. Add the account again." };
  const res = await call(f, c.token_url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.client_id, client_secret: c.client_secret, scope: MOT_SCOPE }).toString(),
  });
  if (!res) return { error: "DVSA's sign-in didn't answer." };
  if (!res.ok) {
    console.error(`Athena car: DVSA sign-in answered ${res.status}`);
    return { error: res.status === 400 || res.status === 401 ? "DVSA didn't accept the client ID and secret. Add them again in Sources." : busy("DVSA") };
  }
  const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!body?.access_token) return { error: "DVSA's sign-in answered without a token." };
  motToken = { for: c.client_id, token: body.access_token, until: now + Math.max(60, (body.expires_in ?? 3600) - 60) * 1000 };
  return motToken.token;
}

/** One lookup. */
export async function motLookup(registration: string, creds: DvsaCreds | null, f: typeof fetch = fetch, now = Date.now()): Promise<VehicleLookup> {
  if (!creds) return { none: true };
  const token = await dvsaToken(creds, f, now);
  if (typeof token !== "string") return token;
  const res = await call(f, `${MOT_URL}/${encodeURIComponent(registration)}`, {
    headers: { Authorization: `Bearer ${token}`, "X-API-Key": creds.api_key, Accept: "application/json" },
  });
  if (!res) return { error: "DVSA didn't answer." };
  if (res.ok) {
    const record = readMot(await res.json().catch(() => null));
    return record ? { ok: record } : { error: "DVSA answered with something Athena couldn't read." };
  }
  if (res.status === 404) return { notFound: true };
  console.error(`Athena car: DVSA answered ${res.status}`);
  if (res.status === 401) clearMotToken();
  if (res.status === 401 || res.status === 403) return { error: "DVSA didn't accept the API key. Add it again in Sources." };
  if (res.status === 400) return { error: "DVSA couldn't read that registration." };
  return { error: busy("DVSA") };
}

/** The four things DVSA emails, from an account's secrets; null until all four are there. */
export function dvsaCreds(s: Pick<ConnectorSecrets, "token" | "ownClient" | "tokenUrl">): DvsaCreds | null {
  const api_key = s.token?.trim();
  const c = s.ownClient;
  return api_key && c?.client_id && c.client_secret && s.tokenUrl ? { client_id: c.client_id, client_secret: c.client_secret, api_key, token_url: s.tokenUrl } : null;
}

/** "Check connection": a registration too short to be real is refused with 400 only once the client and key are accepted. */
export async function checkDvsaKey(secrets: Pick<ConnectorSecrets, "token" | "ownClient" | "tokenUrl">, f: typeof fetch = fetch): Promise<void> {
  const key = secrets.token?.trim() ?? "";
  if (!key) throw new CarKeyError("Paste your DVSA API key.", true);
  const c = secrets.ownClient;
  if (!c?.client_id || !c.client_secret) throw new CarKeyError("Paste the client ID and client secret DVSA sent.", true);
  if (!secrets.tokenUrl || !MOT_TOKEN_URL.test(secrets.tokenUrl)) throw new CarKeyError("Paste the token URL from DVSA's email. It starts https://login.microsoftonline.com/.", true);
  clearMotToken();
  const r = await motLookup("A", { client_id: c.client_id, client_secret: c.client_secret, api_key: key, token_url: secrets.tokenUrl }, f);
  if ("error" in r && !/registration/.test(r.error)) throw new CarKeyError(r.error, /accept|token URL/.test(r.error));
}

export const dvsaVehicle = (f?: typeof fetch): VehicleImplementation<DvsaCreds> => ({
  credentials: (s) => dvsaCreds(s),
  lookup: (registration, creds) => motLookup(registration, creds, f ?? fetch),
});
