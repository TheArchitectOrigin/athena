// Run: npx tsx --test netlify/lib/car-routes.test.ts
// The car end to end with both registers stubbed at fetch: the registry finds DVLA and DVSA, each account's key is
// read, a registration is looked up, Life admin gets its renewals and the vehicle card has its data. Only DVLA and
// DVSA hear the registration.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { vehicleRegisters, type AccountStore } from "./car-api";
import { handleCarRoutes, runCarSync } from "./car-routes";
import { memoryCar } from "../../lib/car-sync.fixtures";
import { clearMotToken, MOT_URL } from "../../sources/dvsa-mot/api";
import { VES_URL } from "../../sources/dvla/api";
import { MOT_SAMPLE } from "../../sources/dvsa-mot/fixtures/mot";
import { VES_SAMPLE } from "../../sources/dvla/fixtures/ves";
import type { CarCard } from "../../lib/car";

const TOKEN_URL = "https://login.microsoftonline.com/a1b2c3d4-0000-4000-8000-000000000000/oauth2/v2.0/token";
const REG = "AB12CDE";

let calls: Array<{ url: string; method: string; headers: Record<string, string>; body: string }> = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
  clearMotToken();
  calls = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    const u = String(url);
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = init.body ? String(init.body) : "";
    calls.push({ url: u, method: init.method ?? "GET", headers, body });
    if (u === VES_URL) {
      if (headers["x-api-key"] !== "dvla-key") return Response.json({ message: "Forbidden" }, { status: 403 });
      const reg = JSON.parse(body).registrationNumber;
      return Response.json({ ...VES_SAMPLE, registrationNumber: reg, make: "FORD", colour: "BLUE", yearOfManufacture: 2019, taxStatus: "Taxed", taxDueDate: "2027-04-01", motStatus: "Valid", motExpiryDate: "2026-12-01" });
    }
    if (u === TOKEN_URL) return Response.json({ token_type: "Bearer", expires_in: 3599, access_token: "mot-token" });
    if (u.startsWith(`${MOT_URL}/`)) {
      if (headers.Authorization !== "Bearer mot-token" || headers["X-API-Key"] !== "mot-key") return Response.json({ errorCode: "MOTH-FB-03" }, { status: 403 });
      return Response.json({ ...MOT_SAMPLE, registration: u.split("/").pop(), motTests: MOT_SAMPLE.motTests.map((t, i) => (i === 0 ? { ...t, expiryDate: "2026-12-01" } : t)) });
    }
    return new Response("not stubbed", { status: 599 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Made-up accounts: an older DVLA account with a stale key, the newer one with the right key, and a DVSA client. */
const ACCOUNTS: AccountStore = {
  list: async () => [
    { id: "a1", provider: "dvla", auth_type: "token", oauth: {}, has_token: true, updated_at: "2026-10-01T00:00:00Z" },
    { id: "a2", provider: "dvla", auth_type: "token", oauth: {}, has_token: true, updated_at: "2026-11-01T00:00:00Z" },
    { id: "a3", provider: "dvsa-mot", auth_type: "token", oauth: {}, has_token: true, updated_at: "2026-11-01T00:00:00Z" },
    { id: "a4", provider: "strava", auth_type: "oauth", oauth: {}, has_token: true, updated_at: "2026-11-02T00:00:00Z" },
  ],
  secrets: async (id) =>
    id === "a1" ? { token: "old-key" } : id === "a2" ? { token: "dvla-key" } : id === "a3" ? { token: "mot-key", ownClient: { client_id: "client-1", client_secret: "secret-1" }, tokenUrl: TOKEN_URL } : { tokens: { access_token: "x" } },
};
const NONE: AccountStore = { list: async () => [], secrets: async () => null };

const reply = (data: unknown, status = 200) => Response.json(data, { status });
const req = (method: string, body?: unknown) => new Request("https://athena.test/api/car", { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });

test("key, then lookup, then renewals and the card: the real path with both registers stubbed", async () => {
  const errors: string[] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
  try {
    const registers = await vehicleRegisters({ accounts: ACCOUNTS });
    assert.deepEqual(registers.map((r) => [r.source, r.ready]), [["dvla", true], ["dvsa_mot", true]]);
    const car = memoryCar(registers);
    const deps = { ports: car.ports, today: "2026-11-10" };

    const added = await handleCarRoutes(req("POST", { registration: "ab12 cde" }), new URL("https://athena.test/api/car/vehicles"), ["api", "car", "vehicles"], reply, deps);
    assert.equal(added!.status, 201);
    const body = (await added!.json()) as { id: string; ready: string[]; vehicles: CarCard[] };
    assert.deepEqual(body.ready, ["dvla", "dvsa_mot"]);

    // DVLA: the registration in a POST body, never the URL, with the newest account's key. DVSA: a token once, then the lookup.
    const ves = calls.filter((c) => c.url === VES_URL);
    assert.equal(ves.length, 1);
    assert.equal(ves[0].method, "POST");
    assert.equal(ves[0].headers["x-api-key"], "dvla-key");
    assert.deepEqual(JSON.parse(ves[0].body), { registrationNumber: REG });
    assert.equal(calls.filter((c) => c.url === TOKEN_URL).length, 1);
    assert.equal(calls.filter((c) => c.url === `${MOT_URL}/${REG}`).length, 1);
    const hosts = new Set(calls.map((c) => new URL(c.url).host));
    assert.deepEqual([...hosts].sort(), ["driver-vehicle-licensing.api.gov.uk", "history.mot.api.gov.uk", "login.microsoftonline.com"]);
    assert.ok(!calls.some((c) => c.url === TOKEN_URL && c.body.includes(REG)), "the sign-in never hears the registration");

    // Life admin: one MOT and one tax renewal, named by the car. The MOT date is the same at both: DVSA's, with the test behind it.
    assert.deepEqual([...car.assets.values()].map((a) => [a.name, a.renews_on, a.source_id]), [["Ford Focus MOT", "2026-12-01", "dvsa_mot"], ["Ford Focus tax", "2027-04-01", "dvla"]]);

    // The card.
    const [card] = body.vehicles;
    assert.equal(card.label, "Ford Focus");
    assert.equal(card.registration, REG);
    assert.equal(card.plate, "AB12 CDE");
    assert.equal(card.colour, "BLUE");
    assert.equal(card.year, 2019);
    assert.deepEqual(card.inspection, { on: "2026-12-01", days: 21, status: "valid" });
    assert.equal(card.tax.status, "valid");
    assert.deepEqual(card.last_test, { date: "2025-02-17", passed: true, distance: 41830 });
    assert.equal(card.advisories.length, 3);

    // The daily read: nothing more today; tomorrow one read per register, and the token is reused.
    assert.equal(await runCarSync("2026-11-10", { ports: car.ports }), 0);
    assert.equal(await runCarSync("2026-11-11", { ports: car.ports }), 1);
    assert.equal(calls.filter((c) => c.url === VES_URL).length, 2);
    assert.equal(calls.filter((c) => c.url === TOKEN_URL).length, 1);
    assert.equal(car.assets.size, 2, "no duplicates");

    // Taking it off archives both renewals.
    const gone = await handleCarRoutes(req("DELETE"), new URL(`https://athena.test/api/car/vehicles/${body.id}`), ["api", "car", "vehicles", body.id], reply, deps);
    assert.equal(gone!.status, 200);
    assert.ok([...car.assets.values()].every((a) => a.archived_at));
  } finally {
    console.error = was;
  }
  assert.ok(errors.every((e) => !e.includes(REG)), "the registration is never logged");
});

test("without keys: the register says so and nothing errors", async () => {
  const registers = await vehicleRegisters({ accounts: NONE });
  assert.ok(registers.every((r) => !r.ready));
  const car = memoryCar(registers);
  const deps = { ports: car.ports, today: "2026-11-10" };
  const got = await handleCarRoutes(req("GET"), new URL("https://athena.test/api/car"), ["api", "car"], reply, deps);
  assert.deepEqual(await got!.json(), { vehicles: [], ready: [] });
  const add = await handleCarRoutes(req("POST", { registration: REG }), new URL("https://athena.test/api/car/vehicles"), ["api", "car", "vehicles"], reply, deps);
  assert.equal(add!.status, 400);
  assert.equal(((await add!.json()) as { error: string }).error, "Add a DVLA or DVSA key first, so Athena can look the car up.");
  assert.deepEqual(await registers[0].lookup(REG), { none: true });
  assert.equal(calls.length, 0, "nothing is sent");
});

test("a DVSA account missing its client isn't a key", async () => {
  const registers = await vehicleRegisters({ accounts: { list: ACCOUNTS.list, secrets: async (id) => (id === "a3" ? { token: "mot-key" } : ACCOUNTS.secrets(id)) } });
  assert.deepEqual(registers.map((r) => [r.source, r.ready]), [["dvla", true], ["dvsa_mot", false]]);
});
