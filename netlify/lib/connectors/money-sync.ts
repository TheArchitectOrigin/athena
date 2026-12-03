/**
 * Bank accounts and the energy meters into sealed days, with no model in
 * between (lib/money.ts). The Home collection's hourly run calls
 * syncMoneyHome (netlify/lib/home/home-run.ts); so does a Life log run, before
 * Claude starts, for an account no enabled Home reads (an older Life log, or
 * Home turned off). A bank is any source whose connection provides
 * `transactions`, read through its server module's implementation
 * (lib/capabilities/transactions.ts). Sealed sources' tools are never offered
 * to Claude (runner.ts skips them, as it does Swarm), so amounts, merchants
 * and when you're home never leave Athena.
 *
 * Each run, per account:
 *  1. Re-reads the last RECENT_DAYS whole days and replaces them, so a
 *     pending payment that settled, a refund or a late meter reading is put
 *     right.
 *  2. Backfills older days, a step a run, with how far it got kept in
 *     settings (`money_backfill`):
 *     - A bank: its implementation's backfill() step (Monzo reads everything
 *       it will give, once; Starling a month a run).
 *     - Octopus: as many months as fit before the run's deadline, back
 *       OCTOPUS_HISTORY_MONTHS (octopus-history.ts) or to the first month
 *       with no readings. The background history load (backfill.ts) reads
 *       the same months on connect; while it's running the run leaves the
 *       history to it, and once it's done so is the run's.
 *
 * The meters' account, when its address carries the Octopus account number,
 * also has its tariff and prices read once a day for House's costs
 * (readOctopusTariffs, kept sealed by lib/tariff-store.ts).
 *
 * Then regular payments are worked out again from the sealed days, with
 * each bank's direct debit mandates when it lists them (lib/recurring.ts,
 * refreshRecurring in lib/money.ts).
 *
 * The run summary gets counts of days only: never an amount, a merchant or a
 * kWh figure.
 */
import { qRaw } from "#lib/db";
import { addDays, zonedToday } from "#lib/dates";
import { dayList, moneyDays, refreshRecurring, saveHomeDays, saveMoneyDays, type MoneyTxn } from "#lib/money";
import type { Mandate } from "#lib/recurring";
import { isSealedSync } from "#lib/capabilities/home";
import type { TransactionsAccount, TransactionsImplementation } from "#lib/capabilities/transactions";
import { connectionFor, storageKeyOf } from "#lib/sources/types";
import { SOURCE_MANIFESTS } from "#sources/index";
import { SOURCE_SERVERS } from "#sources/server";
import { capabilityOf, type CapabilityImplementations } from "../sources";
import { callTool, type OpenConnector } from "./mcp-client";
import { getConnectorWithSecrets } from "#lib/connectors";
import { clearTariffStore, loadTariffStore, saveTariffStore } from "#lib/tariff-store";
import { energyDays, type EnergyImplementation, type EnergyReader } from "#lib/capabilities/energy";
import { TARIFF_HISTORY_DAYS } from "#lib/tariff";
import { stepBack } from "./octopus-history";
import { getBackfill } from "./backfill";
import { provenanceFromConnector } from "#lib/provenance";

export const RECENT_DAYS = 7;
const STATE_KEY = "money_backfill";

interface BackfillState {
  /** YYYY-MM-DD: everything before this is still to read. */
  before?: string;
  done?: boolean;
}

async function loadState(): Promise<Record<string, BackfillState>> {
  const [row] = await qRaw<{ value: Record<string, BackfillState> }>(`SELECT value FROM settings WHERE key = $1`, [STATE_KEY]);
  return row?.value ?? {};
}

async function saveState(state: Record<string, BackfillState>): Promise<void> {
  await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [STATE_KEY, JSON.stringify(state)]);
}

/** Start an account's history again (its meters changed under Edit): the next runs backfill what's new. */
export async function forgetBackfill(connectorId: string): Promise<void> {
  const state = await loadState();
  // The sign-in's own key, and each of its accounts' when it reads several (syncBank).
  const mine = Object.keys(state).filter((k) => k === connectorId || k.startsWith(`${connectorId}:`));
  if (!mine.length) return;
  for (const k of mine) delete state[k];
  await saveState(state);
}

/**
 * The account's implementation of a capability, from its source's server module, when the connection it uses
 * provides it; undefined otherwise (an MCP connection, or a source that doesn't provide it).
 */
export function implementationFor<K extends keyof CapabilityImplementations>(connector: OpenConnector["connector"], cap: K): CapabilityImplementations[K] | undefined {
  const m = SOURCE_MANIFESTS.find((x) => x.id === connector.provider);
  if (!m || !(connectionFor(m, connector)?.provides as readonly string[] | undefined)?.includes(cap)) return undefined;
  return capabilityOf(SOURCE_SERVERS.find((x) => x.id === connector.provider), cap);
}

/** The open account as an implementation reads it: its own tools, through callTool's checks. */
const accountOf = (open: OpenConnector): TransactionsAccount => ({ call: (name, args) => callTool(open, name, args) });

/** The source's name, as the run summary says it. */
const serviceName = (open: OpenConnector): string => SOURCE_MANIFESTS.find((m) => m.id === open.connector.provider)?.label ?? open.connector.name;

export interface MoneySyncResult {
  service: string;
  days: number;
  changed: number;
  linked?: number;
  backfilled: boolean;
  /** The tariff was read again today (a supplier whose account can say: Octopus with an account number). */
  tariff?: "read" | "failed";
}

/**
 * The tariff and its prices, at most once a day, while the account can say
 * (its tariffKey: Octopus's account number in the address); dropped when it no
 * longer can. Never throws: costs are extra, and the kWh are already saved.
 */
export async function refreshTariff(impl: EnergyImplementation, reader: () => Promise<EnergyReader>, connector: OpenConnector["connector"], today: string): Promise<"read" | "failed" | undefined> {
  try {
    const key = impl.tariffKey?.(connector) ?? null;
    const kept = await loadTariffStore().catch(() => null);
    if (!key) {
      if (kept) await clearTariffStore();
      return undefined;
    }
    if (kept && kept.fetched_on === today && kept.account === key) return undefined;
    const store = await (await reader()).tariff?.({ today, since: addDays(today, -TARIFF_HISTORY_DAYS) });
    if (!store) return undefined;
    await saveTariffStore(store, { provenance: provenanceFromConnector(connector, "sync") });
    return "read";
  } catch {
    return "failed";
  }
}

/**
 * One bank sign-in, through its transactions implementation: every account it lists, the recent days replaced, then
 * a step of each account's history. All its accounts' payments are sealed together under the source's storage key.
 */
export async function syncBank(open: OpenConnector, impl: TransactionsImplementation, ctx: { now: Date; tz: string; deadline: number }): Promise<MoneySyncResult> {
  const source = storageKeyOf(open.connector.provider);
  const account = accountOf(open);
  const today = zonedToday(ctx.now, ctx.tz);
  const first = addDays(today, -(RECENT_DAYS - 1));
  const tomorrow = addDays(today, 1);
  const accounts = await impl.accounts(account);
  const recent: MoneyTxn[] = [];
  for (const a of accounts) recent.push(...(await impl.transactions(account, { account: a.id, after: first, before: tomorrow })).items);
  const provenance = provenanceFromConnector(open.connector, "sync");
  const r1 = await saveMoneyDays(source, moneyDays(recent, ctx.tz, dayList(first, today)), { tz: ctx.tz, provenance });
  const out: MoneySyncResult = { service: serviceName(open), days: r1.days, changed: r1.changed, linked: r1.linked, backfilled: false };

  const state = await loadState();
  // One account keeps the sign-in's own key (as before accounts were listed); several are kept apart.
  const keyOf = (id: string) => (accounts.length === 1 ? open.connector.id : `${open.connector.id}:${id}`);
  const older: MoneyTxn[] = [];
  let stepped = false;
  for (const a of accounts) {
    const mine = state[keyOf(a.id)] ?? {};
    if (mine.done || Date.now() > ctx.deadline) continue;
    const step = await impl.backfill(account, { account: a.id, today, first, state: mine });
    older.push(...step.items);
    state[keyOf(a.id)] = step.state;
    stepped = true;
  }
  if (stepped) {
    const r2 = await saveMoneyDays(source, moneyDays(older, ctx.tz), { tz: ctx.tz, provenance });
    await saveState(state);
    out.days += r2.days;
    out.changed += r2.changed;
    out.linked = (out.linked ?? 0) + r2.linked;
  }
  out.backfilled = accounts.every((a) => state[keyOf(a.id)]?.done);
  return out;
}

/**
 * One energy account, through its energy implementation: every meter's
 * readings for the last few days, resampled to local half hours and replaced
 * (readings arrive a day or so late), the tariff once a day, then as many
 * months of history as fit before the deadline.
 */
export async function syncMeter(open: OpenConnector, impl: EnergyImplementation, ctx: { now: Date; tz: string; deadline: number }): Promise<MoneySyncResult> {
  const today = zonedToday(ctx.now, ctx.tz);
  const first = addDays(today, -3);
  const source = storageKeyOf(open.connector.provider);
  let opened: Promise<EnergyReader> | undefined;
  const reader = () =>
    (opened ??= getConnectorWithSecrets(open.connector.id).then((full) => {
      if (!full) throw new Error("the account is gone");
      return impl.open(full.connector, full.secrets, { tz: ctx.tz });
    }));
  const provenance = provenanceFromConnector(open.connector, "sync");
  const r1 = await saveHomeDays(source, await energyDays(await reader(), first, today, ctx.tz), { tz: ctx.tz, provenance });
  const out: MoneySyncResult = { service: serviceName(open), days: r1.days, changed: r1.changed, backfilled: false };
  const tariff = await refreshTariff(impl, reader, open.connector, today);
  if (tariff) out.tariff = tariff;
  const state = await loadState();
  const mine = state[open.connector.id] ?? {};
  if (mine.done || Date.now() > ctx.deadline) return out;
  // The background load has it, or has finished it.
  const load = await getBackfill(open.connector.id).catch(() => null);
  if (load?.state === "done") {
    state[open.connector.id] = { done: true };
    await saveState(state);
    out.backfilled = true;
    return out;
  }
  if (load?.state === "running" && load.lease_until && load.lease_until > new Date().toISOString()) return out;
  const r = await stepBack(mine, {
    today,
    first,
    deadline: ctx.deadline,
    read: async (after, before) => energyDays(await reader(), after, before, ctx.tz),
    save: async (days, next) => {
      const r2 = await saveHomeDays(source, days, { tz: ctx.tz, provenance });
      out.days += r2.days;
      state[open.connector.id] = next;
      await saveState(state);
      return r2.changed;
    },
  });
  out.changed += r.changed;
  out.backfilled = !!r.state.done;
  return out;
}

/**
 * Each bank account and meter synced: in a Home run, or before a Life log
 * run's Claude. The answer is a line for the run summary, with counts of days
 * only, or "".
 */
export async function syncMoneyHome(opened: OpenConnector[], ctx: { now: Date; tz: string; budgetMs?: number; report?: (id: string, r: MoneySyncResult | { failed: string }) => void }): Promise<string> {
  const deadline = Date.now() + (ctx.budgetMs ?? 60_000);
  const said: string[] = [];
  let banks = 0;
  let mandates: Mandate[] | undefined;
  for (const open of opened.filter((o) => isSealedSync(o.connector.provider))) {
    try {
      const bank = implementationFor(open.connector, "transactions");
      const meter = bank ? undefined : implementationFor(open.connector, "energy");
      if (!bank && !meter) continue;
      const r = bank ? await syncBank(open, bank, { ...ctx, deadline }) : await syncMeter(open, meter!, { ...ctx, deadline });
      ctx.report?.(open.connector.id, r);
      said.push(`${r.service}: ${r.changed} ${r.changed === 1 ? "day" : "days"} updated${r.backfilled ? ", history done" : ""}${r.tariff === "read" ? ", tariff read" : r.tariff === "failed" ? ", tariff couldn't be read" : ""}.`);
      if (bank) {
        banks++;
        const read = await bank.mandates?.(accountOf(open));
        if (read) mandates = [...(mandates ?? []), ...read];
      }
    } catch (error) {
      ctx.report?.(open.connector.id, { failed: error instanceof Error ? error.message : "unknown problem" });
      said.push(`${open.connector.name} couldn't be read: ${error instanceof Error ? error.message : "unknown problem"}.`);
    }
  }
  // Regular payments, worked out again from the sealed days (lib/recurring.ts). A count only in the summary.
  if (banks) {
    try {
      const n = await refreshRecurring(zonedToday(ctx.now, ctx.tz), mandates ? { mandates } : {});
      said.push(`Regular payments: ${n}.`);
    } catch (error) {
      said.push(`Regular payments couldn't be worked out: ${error instanceof Error ? error.message : "unknown problem"}.`);
    }
  }
  return said.join(" ");
}

