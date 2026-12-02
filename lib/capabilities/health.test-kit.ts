/**
 * The health contract kit: what every health source's test runs, on made-up fixtures. A source's test calls
 * healthContract once; the kit checks its manifest, reads each fixture day through its day() the way the hourly
 * check does (checkHealthDay), and checks that a refused read fails rather than looking like an empty day.
 *
 * The kit uses the test file's own network stub (fixtures() and refused() set what it answers) and adds a guard:
 * a call to any host the manifest doesn't list fails the test.
 *
 *   healthContract("Oura", {
 *     manifest, implementation: ouraHealth, today: "2026-11-07",
 *     fixtures: () => { routes = ALL },
 *     refused: () => { routes = [() => ({ status: 401, body: {} })] },
 *     open: () => openOura(connector, secrets(), "Europe/London"),
 *     days: [{ date: "2026-11-06", expect: { steps: 9876 } }, { date: "2026-10-01", expect: null }],
 *   });
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { storageKeyOf, type SourceManifest } from "../sources/types";
import { checkHealthDay, choiceOfFigure, healthCapabilityProblems, type HealthAccount, type HealthCapability, type HealthFigures, type HealthImplementation } from "./health";

export interface HealthContractFixtures {
  manifest: Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities"> & { readTools?: string[] };
  implementation: HealthImplementation;
  /** The owner's "today" for the fixture days, YYYY-MM-DD. */
  today: string;
  /** Opens the made-up account. Called after fixtures(). */
  open(): Promise<HealthAccount>;
  /** Puts the made-up account's answers in place. */
  fixtures(): void;
  /** Makes every read fail as the service fails it: signed out, or refused. */
  refused(): void;
  /** Each day and the figures the hourly check should seal for it; null for a day with nothing. */
  days: Array<{ date: string; expect: HealthFigures | null }>;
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

export function healthContract(name: string, f: HealthContractFixtures): void {
  const source = storageKeyOf(f.manifest.id);
  const capability = f.manifest.capabilities.health as HealthCapability | undefined;

  test(`${name}: the manifest says which figures it sends, and a connection provides them`, () => {
    assert.deepEqual(healthCapabilityProblems(capability), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("health")), "a connection provides health");
    assert.ok(f.implementation.tools.length, "day() calls at least one read tool");
    for (const t of [...f.implementation.tools, ...f.implementation.withhold])
      if (f.manifest.readTools) assert.ok(f.manifest.readTools.includes(t), `${t} is one of the read tools the owner can allow`);
  });

  test(`${name}: each day reads as a HealthDay with only the figures the manifest lists, from its own hosts`, async () => {
    f.fixtures();
    const { value: seen, strangers } = await guarded(f.manifest.hosts, async () => {
      const account = await f.open();
      const out: Array<HealthFigures | null> = [];
      for (const d of f.days) out.push(checkHealthDay(await f.implementation.day(account, d.date), source, f.today));
      // Read again: the same answer, so a check that runs twice saves nothing new.
      for (const [i, d] of f.days.entries()) assert.deepEqual(checkHealthDay(await f.implementation.day(account, d.date), source, f.today), out[i], `${d.date} read twice`);
      return out;
    });
    assert.deepEqual(strangers, [], "only the manifest's hosts are called");
    for (const [i, d] of f.days.entries()) {
      assert.deepEqual(seen[i], d.expect === null ? null : { date: d.date, source, ...d.expect }, d.date);
      for (const field of Object.keys(d.expect ?? {})) {
        const choice = choiceOfFigure(field);
        assert.ok(choice, `${field} is a figure the contract knows`);
        assert.ok(capability?.metrics[choice!] !== undefined, `${d.date}: it sends ${field}, so capabilities.health.metrics lists ${choice}`);
      }
    }
  });

  test(`${name}: a refused read fails; it never looks like a day with nothing`, async () => {
    f.fixtures();
    const { value: account } = await guarded(f.manifest.hosts, () => f.open());
    f.refused();
    const date = f.days.find((d) => d.expect)?.date ?? f.today;
    const { strangers } = await guarded(f.manifest.hosts, () => assert.rejects(f.implementation.day(account, date)));
    assert.deepEqual(strangers, [], "the read failed without calling a host the manifest doesn't list");
  });
}
