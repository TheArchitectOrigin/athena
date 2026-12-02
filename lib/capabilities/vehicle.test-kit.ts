/**
 * The vehicle contract kit: what every vehicle register's test runs, on made-up fixtures. A register's test calls
 * vehicleContract once; the kit checks its manifest and plate rules, reads each fixture registration through its
 * lookup the way the car sync does (checkVehicleRecord), and checks that a refused read is an error in the owner's
 * words rather than a record, a "not found" or a throw, and that no registration reaches a log line or an error.
 *
 * The kit uses the test file's own network stub (fixtures() and refused() set what it answers) and adds a guard:
 * a call to any host the manifest doesn't list fails the test.
 *
 *   vehicleContract("DVLA", {
 *     manifest, implementation: dvlaVehicle(),
 *     secrets: { token: "made-up-key" },
 *     fixtures: () => { routes = ALL }, refused: () => { routes = [() => ({ status: 403, body: {} })] },
 *     plates: [{ typed: "ab12 cde", stored: "AB12CDE", shown: "AB12 CDE" }],
 *     lookups: [{ registration: "AB12CDE", expect: { make: "FORD" } }, { registration: "ZZ99ZZZ", expect: "notFound" }],
 *   });
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import {
  checkVehicleRecord,
  DUE_WHATS,
  normalisePlate,
  showPlate,
  vehicleCapabilityProblems,
  type VehicleCapability,
  type VehicleImplementation,
  type VehicleLookup,
  type VehicleRecord,
  type VehicleSecrets,
} from "./vehicle";

export interface VehicleContractFixtures {
  manifest: Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities" | "dues">;
  implementation: VehicleImplementation;
  /** A made-up account's secrets, complete. */
  secrets: VehicleSecrets;
  /** Puts the made-up register's answers in place. */
  fixtures(): void;
  /** Makes every read fail as the service fails it: a key it doesn't accept. */
  refused(): void;
  /** Plates as an owner types them, as stored, and as shown. `stored: null` for one the rules refuse. */
  plates: Array<{ typed: string; stored: string | null; shown?: string }>;
  /** Each registration and what its record holds (the fields given are compared), or "notFound". */
  lookups: Array<{ registration: string; expect: Partial<VehicleRecord> | "notFound" }>;
}

/** Runs fn with every fetch checked against the manifest's hosts, and console.error collected. */
async function guarded<T>(hosts: readonly string[], fn: () => Promise<T>): Promise<{ value: T; strangers: string[]; logged: string[] }> {
  const inner = globalThis.fetch;
  const was = console.error;
  const strangers: string[] = [];
  const logged: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!hosts.includes(url.hostname)) {
      strangers.push(url.hostname);
      throw new Error(`${url.hostname} isn't in the manifest's hosts`);
    }
    return inner(input, init);
  }) as typeof fetch;
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  try {
    return { value: await fn(), strangers, logged };
  } finally {
    globalThis.fetch = inner;
    console.error = was;
  }
}

export function vehicleContract(name: string, f: VehicleContractFixtures): void {
  const capability = f.manifest.capabilities.vehicle as unknown as VehicleCapability | undefined;

  test(`${name}: the manifest names the register's country, words and plates, and a connection provides vehicle`, () => {
    assert.deepEqual(vehicleCapabilityProblems(capability), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("vehicle")), "a connection provides vehicle");
    const dues = Object.keys(f.manifest.dues ?? {});
    assert.ok(dues.length, "it declares the dates it keeps");
    for (const d of dues) assert.ok((DUE_WHATS as readonly string[]).includes(d), `${d} is one of ${DUE_WHATS.join(", ")}`);
  });

  test(`${name}: plates normalise and show by the manifest's rules`, () => {
    for (const p of f.plates) {
      assert.equal(normalisePlate(capability!.plate, p.typed), p.stored, p.typed);
      if (p.stored && p.shown) assert.equal(showPlate(capability!.plate, p.stored), p.shown, p.stored);
      if (p.stored) assert.equal(normalisePlate(capability!.plate, p.stored), p.stored, `${p.stored} normalises to itself`);
    }
  });

  test(`${name}: credentials come from a complete account only`, () => {
    assert.notEqual(f.implementation.credentials(f.secrets), null);
    assert.equal(f.implementation.credentials({}), null);
  });

  test(`${name}: each lookup is a record in the contract, from its own hosts, the same when read twice`, async () => {
    f.fixtures();
    const key = f.implementation.credentials(f.secrets);
    const { value: seen, strangers, logged } = await guarded(f.manifest.hosts, async () => {
      const out: VehicleLookup[] = [];
      for (const l of f.lookups) out.push(await f.implementation.lookup(l.registration, key));
      for (const [i, l] of f.lookups.entries()) assert.deepEqual(await f.implementation.lookup(l.registration, key), out[i], `${l.registration} read twice`);
      return out;
    });
    assert.deepEqual(strangers, [], "only the manifest's hosts are called");
    for (const [i, l] of f.lookups.entries()) {
      const a = seen[i];
      if (l.expect === "notFound") {
        assert.deepEqual(a, { notFound: true }, l.registration);
        continue;
      }
      assert.ok("ok" in a, `${l.registration}: ${JSON.stringify(a)}`);
      const record = checkVehicleRecord(a.ok);
      assert.deepEqual(record, a.ok, `${l.registration}: the record is already in the contract's shape`);
      for (const [k, v] of Object.entries(l.expect)) assert.deepEqual(record[k as keyof VehicleRecord], v, `${l.registration}: ${k}`);
      for (const d of record.dues) assert.ok(f.manifest.dues?.[d.what], `${l.registration}: it sends a ${d.what} date, so its manifest's dues list it`);
      if (record.tests !== null) assert.ok(capability?.tests, `${l.registration}: it sends tests, so capabilities.vehicle.tests is true`);
    }
    for (const line of logged) for (const l of f.lookups) assert.ok(!line.includes(l.registration), "a registration never reaches a log line");
  });

  test(`${name}: a refused read is an error in words; it never looks like a record or a missing car, and never throws`, async () => {
    f.refused();
    const key = f.implementation.credentials(f.secrets);
    const registration = f.lookups[0].registration;
    const { value: a, strangers, logged } = await guarded(f.manifest.hosts, () => f.implementation.lookup(registration, key));
    assert.deepEqual(strangers, []);
    assert.ok("error" in a && a.error.trim(), JSON.stringify(a));
    assert.ok(!("error" in a && a.error.includes(registration)), "the error doesn't repeat the registration");
    for (const line of logged) assert.ok(!line.includes(registration), "a registration never reaches a log line");
  });
}
