/**
 * The energy contract kit: what every energy source's test runs, on made-up fixtures. A source's test calls
 * energyContract once; the kit checks its manifest, lists its meters, reads a window from each the way the sync does
 * (energyDays: resampled to local half hours), reads the tariff when it says it can, and checks that a refused read
 * fails rather than looking like a day with no energy used.
 *
 * The kit uses the test file's own network stub (fixtures() and refused() set what it answers) and adds a guard:
 * a call to any host the manifest doesn't list fails the test.
 *
 *   energyContract("Octopus Energy", {
 *     manifest, implementation: octopusEnergy, tz: "UTC",
 *     connector: { id: "o1", provider: manifest.id, url: address }, secrets: { token: "sk_test" },
 *     fixtures: () => stub(...), refused: () => stub(...401),
 *     window: { after: "2026-11-06", before: "2026-11-07", days: { "2026-11-06": { kwh: 8.4 } } },
 *   });
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { isCurrency } from "./transactions";
import { energyCapabilityProblems, energyDays, INTERVALS, type EnergyCapability, type EnergyImplementation, type HomeDayFigures } from "./energy";

export interface EnergyContractFixtures {
  manifest: Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities">;
  implementation: EnergyImplementation;
  tz: string;
  /** The made-up account, as the sync passes it to open(). */
  connector: { id: string; provider: string; url: string };
  secrets: { token?: string; tokens?: unknown };
  /** Puts the made-up account's answers in place. */
  fixtures(): void;
  /** Makes every read fail as the supplier fails it: a refused key, or signed out. */
  refused(): void;
  /** A window of local days, [after, before), and what each day should hold once resampled (the figures to check). */
  window: { after: string; before: string; days: Record<string, Partial<HomeDayFigures>> };
  /** The day the tariff is read on, when the manifest says it reads one. */
  today?: string;
}

/** Runs fn with every fetch checked against the manifest's hosts. */
async function guarded<T>(hosts: readonly string[], fn: () => Promise<T>): Promise<{ value: T; strangers: string[] }> {
  const inner = globalThis.fetch;
  const strangers: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!hosts.includes(url.hostname)) {
      strangers.push(url.hostname);
      throw new Error(`${url.hostname} isn't in the manifest's hosts`);
    }
    return inner(input, init);
  }) as typeof fetch;
  try {
    return { value: await fn(), strangers };
  } finally {
    globalThis.fetch = inner;
  }
}

const near = (a: number | undefined, b: number | undefined, what: string) => {
  assert.ok(a !== undefined && b !== undefined && Math.abs(a - b) < 0.01, `${what}: ${a} against ${b}`);
};

export function energyContract(name: string, f: EnergyContractFixtures): void {
  const capability = f.manifest.capabilities.energy as EnergyCapability | undefined;
  const open = () => f.implementation.open(f.connector, f.secrets, { tz: f.tz });

  test(`${name}: the manifest says which fuels and how often, and a connection provides energy`, () => {
    assert.deepEqual(energyCapabilityProblems(capability), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("energy")), "a connection provides energy");
    assert.equal(!!capability?.tariff, !!f.implementation.tariffKey, "capabilities.energy.tariff says whether it can read a tariff");
  });

  test(`${name}: its meters are listed, and each reads as kWh or m³ readings in the window, from its own hosts`, async () => {
    f.fixtures();
    const { value, strangers } = await guarded(f.manifest.hosts, async () => {
      const reader = await open();
      const meters = await reader.meters();
      const from = new Date(`${f.window.after}T00:00:00Z`).getTime() - 86_400_000;
      const to = new Date(`${f.window.before}T00:00:00Z`).getTime() + 86_400_000;
      for (const m of meters) {
        const read = () => reader.readings(m, { after: new Date(from).toISOString(), before: new Date(to).toISOString() });
        const rs = await read();
        assert.ok(rs.length, `${m.id}: readings in the window`);
        for (const r of rs) {
          assert.ok(Number.isFinite(Date.parse(r.start)) && Date.parse(r.start) >= from && Date.parse(r.start) < to, `${m.id}: ${r.start} is in the window`);
          assert.ok(Number.isFinite(r.kwh) && r.kwh >= 0, `${m.id}: a reading is a number, 0 or more`);
        }
        assert.deepEqual(await read(), rs, `${m.id}: read twice, the same`);
      }
      return { meters, days: await energyDays(reader, f.window.after, f.window.before, f.tz) };
    });
    assert.deepEqual(strangers, [], "only the manifest's hosts are called");
    assert.ok(value.meters.length, "at least one meter");
    assert.equal(new Set(value.meters.map((m) => m.id)).size, value.meters.length, "meter ids are unique");
    for (const m of value.meters) {
      assert.ok(capability?.fuels.includes(m.fuel), `${m.id}: ${m.fuel} is one of the manifest's fuels`);
      assert.equal(m.interval, INTERVALS[capability!.interval], `${m.id}: reports as often as the manifest says`);
    }
    for (const [date, want] of Object.entries(f.window.days)) {
      const got = value.days.get(date);
      assert.ok(got, `${date}: a day`);
      if (want.kwh !== undefined) near(got!.kwh, want.kwh, `${date} electricity`);
      if (want.gas_kwh !== undefined) near(got!.gas_kwh, want.gas_kwh, `${date} gas`);
      if (got!.half_hours) {
        assert.equal(got!.half_hours.length, 48, `${date}: 48 half hours`);
        near(got!.half_hours.reduce((s, v) => s + v, 0), got!.kwh, `${date}: the half hours add up to the day`);
      }
    }
  });

  if (capability?.tariff)
    test(`${name}: the tariff comes with its currency, and prices for each fuel`, async () => {
      f.fixtures();
      const today = f.today ?? f.window.before;
      assert.ok(f.implementation.tariffKey?.(f.connector), "the made-up account can read a tariff");
      const { value: store, strangers } = await guarded(f.manifest.hosts, async () => (await open()).tariff!({ today, since: f.window.after }));
      assert.deepEqual(strangers, []);
      assert.ok(store, "a tariff");
      assert.ok(isCurrency(store!.currency), "currency is ISO 4217");
      assert.equal(store!.fetched_on, today);
      assert.ok(store!.agreements.length, "at least one agreement");
      for (const a of store!.agreements) {
        assert.ok(a.fuel === "electricity" || a.fuel === "gas");
        assert.ok(a.unit.length && a.standing.length, `${a.tariff}: unit rates and standing charges`);
        for (const [from, to, p] of [...a.unit, ...a.standing]) assert.ok(Number.isInteger(from) && Number.isInteger(to) && Number.isFinite(p), `${a.tariff}: rates are [from, to, price]`);
      }
    });

  test(`${name}: a refused read fails; it never looks like a day with nothing used`, async () => {
    f.fixtures();
    const { value: reader } = await guarded(f.manifest.hosts, () => open());
    const meters = await reader.meters();
    f.refused();
    const after = `${f.window.after}T00:00:00Z`;
    const before = `${f.window.before}T00:00:00Z`;
    const { strangers } = await guarded(f.manifest.hosts, () => assert.rejects(reader.readings(meters[0], { after, before })));
    assert.deepEqual(strangers, []);
  });
}
