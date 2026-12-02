/**
 * The transactions capability: card payments and debits from a bank (MoneyTxn), the units they're in, and what a
 * bank's server module implements. Pure: the app, the server and the contract kit (transactions.test-kit.ts) all read
 * it. Storage, sealing and the Money page are in lib/money.ts; regular payments in lib/recurring.ts.
 *
 * Sources. A bank is a source whose manifest lists `transactions` under capabilities (TransactionsCapability) and
 * whose server module implements TransactionsImplementation. The sync (netlify/lib/connectors/money-sync.ts) reads
 * every account it lists, then backfills a step a run, then reads its mandates when it has them. Money typed in by
 * hand is source `manual`, through the same days.
 *
 * Units. An amount is a whole number of the currency's minor units, with the currency's ISO 4217 code beside it.
 * How many digits a minor unit has comes from Intl (minorDigits): 2 for GBP and EUR, 0 for JPY, 3 for KWD. Nothing
 * divides by 100, and nothing assumes pounds.
 */
import type { MoneyCategory } from "../day-types";
import { MONEY_CATEGORIES } from "../day-types";
import type { Mandate } from "../recurring";
import { locale } from "../region";

// ---------- Units ----------

const digitsCache = new Map<string, number>();

/** ISO 4217 codes in use, as Intl knows them; "XXX" (no currency) isn't one. */
const KNOWN_CURRENCIES: ReadonlySet<string> | null = (() => {
  try {
    return new Set(Intl.supportedValuesOf("currency"));
  } catch {
    return null;
  }
})();

/** Is this an ISO 4217 currency in use? "GBP", "EUR", "JPY"; not "ABC" or "gbp". */
export function isCurrency(c: unknown): c is string {
  if (typeof c !== "string" || !/^[A-Z]{3}$/.test(c) || c === "XXX") return false;
  return KNOWN_CURRENCIES ? KNOWN_CURRENCIES.has(c) : true;
}

/** The digits after the point in the currency's minor unit: 2 for GBP, 0 for JPY, 3 for KWD. */
export function minorDigits(currency: string): number {
  let d = digitsCache.get(currency);
  if (d === undefined) {
    d = isCurrency(currency) ? new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2 : 2;
    digitsCache.set(currency, d);
  }
  return d;
}

/** Minor units as the currency's main unit: 1234 GBP → 12.34, 1234 JPY → 1234. */
export const toMajor = (minor: number, currency: string): number => minor / 10 ** minorDigits(currency);

/** The main unit as whole minor units, rounded: 12.34 GBP → 1234, 1200 JPY → 1200. */
export const toMinor = (major: number, currency: string): number => Math.round(major * 10 ** minorDigits(currency));

/**
 * An amount for people, in its own currency. `whole`: drop the minor digits (and round to the main unit). "auto"
 * drops them from 10 of the main unit up: "£4.50", "£42", "€12.30", "¥1,200".
 */
export function formatMinor(minor: number, currency: string, opts: { whole?: boolean | "auto"; locale?: string } = {}): string {
  const digits = minorDigits(currency);
  const major = minor / 10 ** digits;
  const whole = opts.whole === "auto" ? Math.abs(major) >= 10 : !!opts.whole;
  const shown = whole ? Math.round(major) : major;
  const places = whole ? 0 : digits;
  try {
    return new Intl.NumberFormat(opts.locale ?? locale(), { style: "currency", currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(shown);
  } catch {
    return `${shown.toFixed(places)} ${currency}`;
  }
}

/**
 * What someone typed ("4.50", "£1,200", "1200") as minor units of the currency, or null when it isn't an amount
 * above 0. A currency with no minor unit (JPY) takes no decimals.
 */
export function parseMinor(text: string, currency: string): number | null {
  const digits = minorDigits(currency);
  const t = text.replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const pattern = digits ? new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`) : /^\d+$/;
  if (!pattern.test(t)) return null;
  const minor = toMinor(Number(t), currency);
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}

// ---------- Records ----------

/**
 * One card payment or debit, as a bank's implementation reads it. Money out only: a refund, income, a move between
 * the owner's own accounts or pots, and a declined payment are left out by the implementation.
 */
export interface MoneyTxn {
  /** The bank's own id: opaque, stable across reads, unique within the source. */
  id: string;
  /** ISO 8601 with an offset or Z. */
  at: string;
  /** Minor units spent, a whole number above 0. */
  amount: number;
  /** ISO 4217. Each payment says its own: a bank account can pay in several in a day. */
  currency: string;
  category: MoneyCategory;
  merchant?: string;
  /**
   * "debit": a payment the payee pulls from the account on a schedule (a direct debit: BACS in the UK, a SEPA direct
   * debit, an ACH debit). Absent for a card payment or a transfer the owner sent. Regular payments read it as a bill.
   */
  kind?: "debit";
}

/** What's wrong with one record, or null. `source` is the storage key it should come from. */
export function moneyTxnProblem(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "a transaction is an object";
  const t = raw as Record<string, unknown>;
  for (const k of Object.keys(t)) if (!["id", "at", "amount", "currency", "category", "merchant", "kind"].includes(k)) return `unknown field ${k}`;
  if (typeof t.id !== "string" || !t.id || t.id.length > 200) return "id: the bank's own id, as text";
  if (typeof t.at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t.at) || !/(Z|[+-]\d{2}:?\d{2})$/.test(t.at) || Number.isNaN(Date.parse(t.at))) return `${t.id}: at is an ISO 8601 time with an offset`;
  if (typeof t.amount !== "number" || !Number.isSafeInteger(t.amount) || t.amount <= 0) return `${t.id}: amount is whole minor units above 0`;
  if (!isCurrency(t.currency)) return `${t.id}: currency is an ISO 4217 code`;
  if (typeof t.category !== "string" || !(MONEY_CATEGORIES as readonly string[]).includes(t.category)) return `${t.id}: category is one of ${MONEY_CATEGORIES.join(", ")}`;
  if (t.merchant !== undefined && (typeof t.merchant !== "string" || !t.merchant.trim())) return `${t.id}: merchant is text`;
  if (t.kind !== undefined && t.kind !== "debit") return `${t.id}: kind is "debit" or absent`;
  return null;
}

// ---------- Categories ----------

/** Delivery apps: a payment to one is a takeaway, whatever the bank calls it. */
const TAKEAWAY = /\b(deliveroo|just ?eat|uber ?eats|dominos?|domino's|papa ?john'?s|pizza ?hut|hungryhouse|lieferando|thuisbezorgd|wolt|glovo|doordash|grubhub|foodora)\b/i;

/** A bank's own categories in Athena's words. null: money that isn't spending (transfers, savings, income). */
export type CategoryMap = Readonly<Record<string, MoneyCategory | null>>;

/** A bank's category in Athena's words, by its map; null for money that isn't spending. A word the map lacks is "general". */
export function categoryFrom(map: CategoryMap, raw: string | undefined, merchant?: string): MoneyCategory | null {
  const c = (raw ?? "").toLowerCase();
  if (merchant && TAKEAWAY.test(merchant)) return "takeaway";
  return c in map ? map[c] : "general";
}

// ---------- What a manifest says ----------

/** What a source's manifest says under capabilities.transactions. */
export interface TransactionsCapability {
  /**
   * How a window is read. cursor: one window, paged by the bank's cursor. window: the bank answers at most
   * `window_days` a call, so the implementation steps through.
   */
  paging: "cursor" | "window";
  window_days?: number;
  /**
   * How history arrives. once: one read on the first run gets all the bank will give. steps: a step a run, back
   * `history_months`.
   */
  history: "once" | "steps";
  history_months?: number;
  /** It lists direct debit mandates (`mandates()`), so regular payments settle bills with no guessing. */
  mandates?: boolean;
}

/** What's wrong with a manifest's capabilities.transactions, in words; empty when it's right. */
export function transactionsCapabilityProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ['capabilities.transactions: say how it pages and how history arrives, as { paging: "cursor", history: "once" }'];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (!["paging", "window_days", "history", "history_months", "mandates"].includes(k)) out.push(`capabilities.transactions: unknown field ${k}`);
  if (o.paging !== "cursor" && o.paging !== "window") out.push('capabilities.transactions.paging: "cursor" or "window"');
  if (o.paging === "window" && !(typeof o.window_days === "number" && Number.isInteger(o.window_days) && o.window_days >= 1)) out.push("capabilities.transactions.window_days: the most days one call answers");
  if (o.history !== "once" && o.history !== "steps") out.push('capabilities.transactions.history: "once" or "steps"');
  if (o.history === "steps" && !(typeof o.history_months === "number" && Number.isInteger(o.history_months) && o.history_months >= 1)) out.push("capabilities.transactions.history_months: how many months back the steps go");
  if (o.mandates !== undefined && typeof o.mandates !== "boolean") out.push("capabilities.transactions.mandates: true or false");
  return out;
}

// ---------- What a source implements (sources/<id>/server.ts) ----------

/** An open account, as an implementation reads it: its own read tools. */
export interface TransactionsAccount {
  call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError?: boolean }>;
}

/** One bank account the sign-in can read. */
export interface BankAccount {
  /** The bank's id, opaque; "main" when the sign-in reads one account only. */
  id: string;
  /** The account's own currency, when the bank says. Payments still carry theirs. */
  currency?: string;
}

/** How far a source's history has been read; kept by the sync between runs. */
export interface HistoryState {
  /** YYYY-MM-DD: everything before this is still to read. */
  before?: string;
  done?: boolean;
}

export interface TransactionsImplementation {
  /** The read tools it calls. */
  tools: string[];
  /** The accounts this sign-in reads. */
  accounts(account: TransactionsAccount): Promise<BankAccount[]>;
  /**
   * Every payment in [after, before) by local day (YYYY-MM-DD), all pages read. `cut_to`: the bank only answered
   * from this day. A read that fails throws; it never returns an empty list.
   */
  transactions(account: TransactionsAccount, w: { account: string; after: string; before: string }): Promise<{ items: MoneyTxn[]; cut_to?: string }>;
  /**
   * One step of history before `first` (the oldest day the recent read covered). Returns what it read and where the
   * history stands now. The sync calls it once a run until `done`.
   */
  backfill(account: TransactionsAccount, w: { account: string; today: string; first: string; state: HistoryState }): Promise<{ items: MoneyTxn[]; state: HistoryState }>;
  /** The direct debit mandates, when the bank lists them; undefined when they couldn't be read (the kept ones stand). */
  mandates?(account: TransactionsAccount): Promise<Mandate[] | undefined>;
}

/** Call a read tool and parse its JSON; a tool error throws. */
export async function readTool<T>(account: TransactionsAccount, tool: string, args: Record<string, unknown>): Promise<T> {
  const r = await account.call(tool, args);
  if (r.isError) throw new Error(r.text.slice(0, 300));
  return JSON.parse(r.text) as T;
}
