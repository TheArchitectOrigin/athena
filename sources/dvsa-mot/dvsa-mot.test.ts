// DVSA's MOT History: its answers read into the vehicle contract (shapes from its OpenAPI spec), the sign-in and key
// checks, and the contract kit on made-up fixtures.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { vehicleContract } from "../../lib/capabilities/vehicle.test-kit";
import { milesToKm } from "../../lib/capabilities/vehicle";
import { CarKeyError } from "../_shared/uk-car/http";
import { checkDvsaKey, clearMotToken, dvsaVehicle, MOT_URL, plainAdvisory, readMot } from "./api";
import { MOT_SAMPLE, NEW_REG_SAMPLE } from "./fixtures/mot";
import manifest from "./manifest";

test("MOT History: tests newest first, readings in km, DVSA's notes in plain words, the MOT due from the latest pass", () => {
  const m = readMot(MOT_SAMPLE)!;
  assert.equal(m.make, "Ford");
  assert.equal(m.model, "Focus");
  assert.equal(m.recall, false);
  assert.deepEqual(m.tests!.map((t) => t.date), ["2025-02-17", "2024-02-21", "2024-02-20", "2023-02-19"]);
  assert.equal(m.tests![0].km, milesToKm(41830));
  assert.equal(m.tests![1].km, null, "UNREADABLE has no reading");
  assert.equal(m.tests![2].km, 55000, "KM kept as it is");
  assert.deepEqual(m.tests![0].notes, [
    { kind: "advisory", text: "Left front tyre worn close to the legal limit or worn on edge" },
    { kind: "advisory", text: "Front brake disc worn, pitted or scored, but not seriously weakened" },
    { kind: "minor", text: "Right rear registration plate lamp inoperative" },
  ]);
  assert.deepEqual(m.tests![2].notes, [{ kind: "major", text: "Right headlamp not working" }]);
  assert.deepEqual(m.tests![3].notes, []);
  assert.deepEqual(m.dues, [{ what: "inspection", on: "2026-03-01", status: null }]);
  assert.equal(readMot({ errorCode: "MOTH-NF-01", errorMessage: "The vehicle requested has not been found" }), null);
});

test("MOT History: a new vehicle's first MOT date is its due date", () => {
  const m = readMot(NEW_REG_SAMPLE)!;
  assert.deepEqual(m.tests, []);
  assert.equal(m.recall, null, "Unknown says nothing");
  assert.deepEqual(m.dues, [{ what: "inspection", on: "2027-03-13", status: null }]);
});

test("advisories in plain words: codes gone, nearside and offside as left and right", () => {
  assert.equal(plainAdvisory("Nearside Front Tyre worn close to legal limit/worn on edge (5.2.3 (e))"), "Left front tyre worn close to the legal limit or worn on edge");
  assert.equal(plainAdvisory("Offside Rear Registration plate lamp inoperative (4.7.1 (b) (ii))"), "Right rear registration plate lamp inoperative");
  assert.equal(plainAdvisory("Oil leak, but not excessive"), "Oil leak, but not excessive");
  // Alternatives joined by a slash, with or without spaces, read as "or".
  assert.equal(plainAdvisory("Brake pipe corroded / covered in grease (1.1.11 (c))"), "Brake pipe corroded or covered in grease");
  assert.equal(plainAdvisory("Tyre slightly damaged/cracking or perishing"), "Tyre slightly damaged or cracking or perishing");
});

const TOKEN_URL = "https://login.microsoftonline.com/a1b2c3d4-0000-4000-8000-000000000000/oauth2/v2.0/token";
const SECRETS = { token: "mot-key", ownClient: { client_id: "client-1", client_secret: "secret-1" }, tokenUrl: TOKEN_URL };
const realFetch = globalThis.fetch;
let refuse = false;
let sent: Array<{ url: string; body: string }> = [];
beforeEach(() => {
  sent = [];
  refuse = false;
  clearMotToken();
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const u = String(input);
    const body = String(init.body ?? "");
    const headers = (init.headers ?? {}) as Record<string, string>;
    sent.push({ url: u, body });
    if (u === TOKEN_URL) {
      const form = new URLSearchParams(body);
      if (form.get("client_secret") !== "secret-1") return Response.json({ error: "invalid_client" }, { status: 401 });
      assert.equal(form.get("grant_type"), "client_credentials");
      assert.equal(form.get("scope"), "https://tapi.dvsa.gov.uk/.default");
      return Response.json({ token_type: "Bearer", expires_in: 3599, access_token: "mot-token" });
    }
    if (u.startsWith(`${MOT_URL}/`)) {
      if (refuse || headers.Authorization !== "Bearer mot-token" || headers["X-API-Key"] !== "mot-key") return Response.json({ errorCode: "MOTH-FB-03" }, { status: 403 });
      const reg = u.split("/").pop();
      if (reg === "A") return Response.json({ errorCode: "MOTH-IV-03", errorMessage: "The VRM provided in the request is invalid" }, { status: 400 });
      if (reg === "AA51AAA") return Response.json(MOT_SAMPLE);
      if (reg === "AB24CDE") return Response.json(NEW_REG_SAMPLE);
      return Response.json({ errorCode: "MOTH-NF-01" }, { status: 404 });
    }
    return new Response("not stubbed", { status: 599 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("the check sends no registration; a bad client, key or token URL is the owner's to fix", async () => {
  await checkDvsaKey(SECRETS);
  assert.ok(sent.every((s) => !s.url.endsWith("/AA51AAA")));
  await assert.rejects(checkDvsaKey({ ...SECRETS, ownClient: { client_id: "client-1", client_secret: "nope" } }), (e: unknown) => e instanceof CarKeyError && e.owner);
  await assert.rejects(checkDvsaKey({ ...SECRETS, tokenUrl: "https://evil.example/token" }), /token URL/);
  await assert.rejects(checkDvsaKey({ ...SECRETS, token: "" }), (e: unknown) => e instanceof CarKeyError && e.owner && /Paste your DVSA API key/.test(e.message));
  await assert.rejects(checkDvsaKey({ token: "mot-key" }), /client ID and client secret/);
  assert.ok(sent.every((s) => !s.url.startsWith("https://evil.example")), "a token URL that isn't Entra's is never called");
});

test("the token is fetched once and reused; the sign-in never hears the registration", async () => {
  const v = dvsaVehicle();
  const key = v.credentials(SECRETS)!;
  await v.lookup("AA51AAA", key);
  await v.lookup("AA51AAA", key);
  assert.equal(sent.filter((s) => s.url === TOKEN_URL).length, 1);
  assert.ok(!sent.some((s) => s.url === TOKEN_URL && s.body.includes("AA51AAA")));
});

vehicleContract("DVSA MOT history", {
  manifest,
  implementation: dvsaVehicle(),
  secrets: SECRETS,
  fixtures: () => {
    refuse = false;
  },
  refused: () => {
    refuse = true;
  },
  plates: [
    { typed: "aa51 aaa", stored: "AA51AAA", shown: "AA51 AAA" },
    { typed: "hello", stored: null },
  ],
  lookups: [
    { registration: "AA51AAA", expect: { make: "Ford", model: "Focus", colour: "Silver", recall: false, dues: [{ what: "inspection", on: "2026-03-01", status: null }] } },
    { registration: "AB24CDE", expect: { tests: [], dues: [{ what: "inspection", on: "2027-03-13", status: null }] } },
    { registration: "ZZ99ZZZ", expect: "notFound" },
  ],
});
