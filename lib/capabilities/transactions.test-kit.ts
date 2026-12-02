/**
 * The transactions contract kit: what every bank's test runs, on made-up fixtures. A source's test calls
 * transactionsContract once; the kit checks its manifest, reads a window through its transactions() the way the sync
 * does, steps through its history until it's done, reads its mandates when it lists them, and checks that a refused
 * read fails rather than looking like a day with nothing spent.
 *
 * The kit uses the test file's own network stub (fixtures() and refused() set what it answers) and adds a guard:
 * a call to any host the manifest doesn't list fails the test.
 *
 *   transactionsContract("Monzo", {
 *     manifest, implementation: monzoTransactions, today: "2026-11-07",
 *     fixtures: () => stub(...), refused: () => stub(...401),
 *     open: () => openMonzo(connector, secrets),
 *     window: { after: "2026-11-06", before: "2026-11-08", ids: ["tx_001", "tx_002"] },
 *   });
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { moneyTxnProblem, transactionsCapabilityProblems, type MoneyTxn, type TransactionsAccount, type TransactionsCapability, type TransactionsImplementation, type HistoryState } from "./transactions";

export interface TransactionsContractFixtures {
  manifest: Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities"> & { readTools?: string[] };
  implementation: TransactionsImplementation;
  /** The owner's "today" for the fixtures, YYYY-MM-DD. */
  today: string;
  /** Opens the made-up account. Called after fixtures(). */
  open(): Promise<TransactionsAccount>;
  /** Puts the made-up account's answers in place. */
  fixtures(): void;
  /** Makes every read fail as the bank fails it: signed out, or refused. */
  refused(): void;
  /** A window to read, [after, before) by local day, and the ids of the spending in it (refunds, transfers and declines left out). */
  window: { after: string; before: string; ids: string[] };
  /** The most backfill() steps the history may take before it says done. Default 40. */
  historySteps?: number;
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

/** Every record passes the contract, and no id comes twice. */
function checkRecords(items: MoneyTxn[], where: string): void {
  for (const t of items) assert.equal(moneyTxnProblem(t), null, `${where}: ${JSON.stringify(t)}`);
  const ids = items.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, `${where}: each id once`);
}

export function transactionsContract(name: string, f: TransactionsContractFixtures): void {
  const capability = f.manifest.capabilities.transactions as TransactionsCapability | undefined;

  test(`${name}: the manifest says how it pages and how history arrives, and a connection provides transactions`, () => {
    assert.deepEqual(transactionsCapabilityProblems(capability), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("transactions")), "a connection provides transactions");
    assert.ok(f.implementation.tools.length, "it calls at least one read tool");
    for (const t of f.implementation.tools) if (f.manifest.readTools) assert.ok(f.manifest.readTools.includes(t), `${t} is one of the read tools the owner can allow`);
    assert.equal(!!capability?.mandates, !!f.implementation.mandates, "capabilities.transactions.mandates says whether it implements mandates()");
  });

  test(`${name}: a window reads as MoneyTxn records, every page, the same twice, from its own hosts`, async () => {
    f.fixtures();
    const { value, strangers } = await guarded(f.manifest.hosts, async () => {
      const account = await f.open();
      const accounts = await f.implementation.accounts(account);
      assert.ok(accounts.length, "it lists at least one account");
      assert.equal(new Set(accounts.map((a) => a.id)).size, accounts.length, "account ids are unique");
      const read = async () => (await Promise.all(accounts.map((a) => f.implementation.transactions(account, { account: a.id, after: f.window.after, before: f.window.before })))).flatMap((r) => r.items);
      return { first: await read(), again: await read() };
    });
    assert.deepEqual(strangers, [], "only the manifest's hosts are called");
    checkRecords(value.first, "the window");
    assert.deepEqual(value.first.map((t) => t.id).sort(), [...f.window.ids].sort(), "the spending in the window, and nothing else");
    assert.deepEqual(value.again, value.first, "read twice, the same records: ids are stable");
  });

  test(`${name}: history steps back until it's done, and never loops`, async () => {
    f.fixtures();
    const limit = f.historySteps ?? 40;
    const { strangers } = await guarded(f.manifest.hosts, async () => {
      const account = await f.open();
      const [first] = await f.implementation.accounts(account);
      let state: HistoryState = {};
      const seen: string[] = [];
      for (let step = 0; ; step++) {
        assert.ok(step < limit, `history done within ${limit} steps`);
        const r = await f.implementation.backfill(account, { account: first.id, today: f.today, first: f.window.after, state });
        checkRecords(r.items, `history step ${step + 1}`);
        if (r.state.done) break;
        assert.ok(r.state.before && r.state.before < (state.before ?? f.window.after), "each step moves further back");
        seen.push(r.state.before!);
        state = r.state;
      }
      // Once done, a further step reads nothing.
      const after = await f.implementation.backfill(account, { account: first.id, today: f.today, first: f.window.after, state: { done: true } });
      assert.deepEqual(after.items, []);
    });
    assert.deepEqual(strangers, []);
  });

  if (f.implementation.mandates)
    test(`${name}: mandates name who may take a payment, and whether it's live`, async () => {
      f.fixtures();
      const { value } = await guarded(f.manifest.hosts, async () => f.implementation.mandates!(await f.open()));
      assert.ok(Array.isArray(value), "mandates read");
      for (const m of value!) {
        assert.ok(typeof m.name === "string" && m.name.trim(), "a mandate has a name");
        assert.equal(typeof m.live, "boolean");
        if (m.last_amount !== undefined) assert.ok(Number.isSafeInteger(m.last_amount) && typeof m.currency === "string", "a last amount comes with its currency");
      }
    });

  test(`${name}: a refused read fails; it never looks like a day with nothing spent`, async () => {
    f.fixtures();
    const { value: account } = await guarded(f.manifest.hosts, () => f.open());
    f.refused();
    const { strangers } = await guarded(f.manifest.hosts, () => assert.rejects(f.implementation.transactions(account, { account: "main", after: f.window.after, before: f.window.before })));
    assert.deepEqual(strangers, [], "the read failed without calling a host the manifest doesn't list");
  });
}
