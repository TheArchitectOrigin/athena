/**
 * Which saved purchase an order or delivery email is about (lib/trips.ts
 * savePurchase and purchaseFor read it). Pure: the caller loads the
 * candidates, opened, and this picks one.
 *
 * An order often arrives in pieces: one confirmation for several things,
 * then a dispatch email per parcel, each with its own tracking number, and
 * the carriers' own emails, which may give only the tracking number and the
 * shop. So, in order:
 *
 *  1. The same order number. At the same shop, or anywhere when the number
 *     is long enough to be the order's own (a marketplace seller's name on a
 *     later email doesn't make it a new order).
 *  2. A tracking number the purchase has had: any of its parcels, not only
 *     the latest.
 *  3. When the email or the purchase has no order number (a carrier's email,
 *     or an order first seen through one): a recent purchase at the same
 *     shop with one of the same things in it, or, for an email that names
 *     nothing, the only open order at that shop still waiting for tracking.
 *
 * Anything less sure makes a new purchase: two orders wrongly joined are
 * harder to notice than two cards for one.
 */
import { isSettled, normaliseReference, retailerKey, sameRetailer, type PurchaseStatus } from "./trip-text";

export interface MatchCandidate {
  id: string;
  retailer: string;
  order_number: string;
  /** Every tracking number it has had: the current one and its other parcels'. */
  tracking_numbers: string[];
  items: string[];
  status: PurchaseStatus;
  /** YYYY-MM-DD. */
  ordered_on: string | null;
  created_at: string | Date;
  archived: boolean;
  /** The owner added it or changed it by hand: never folded into another. */
  owners?: boolean;
}

export interface MatchEmail {
  retailer?: string;
  order_number?: string;
  tracking_number?: string;
  items?: string[];
  /** When the email was sent. */
  at: Date;
}

export type MatchHow = "order" | "tracking" | "items" | "only_open";

/** How long after it was ordered a parcel email without an order number can still be matched by shop and items. */
export const MATCH_DAYS = 90;

/** A number long enough to be one order's own, wherever it's from: Amazon's "202-1234567-1234567", not Shopify's "1001". */
export function distinctiveOrder(normalised: string): boolean {
  return normalised.length >= 8 && /\d/.test(normalised);
}

/** Both shops named, and the same: an empty name or a carrier's doesn't count as the shop. */
export function sameShop(a: string | undefined, b: string | undefined): boolean {
  return !!retailerKey(a ?? "") && !!retailerKey(b ?? "") && sameRetailer(a ?? "", b ?? "");
}

/** An item name compared: case, accents, punctuation and anything in brackets ("(16 GB, Black)") left out. */
export function itemKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Two names for the same thing: the same words, or one the start of the
 * other ("Kindle Paperwhite" and "Kindle Paperwhite 16GB Black"), as long
 * as the shorter says enough to be sure (two words, or eight letters).
 */
export function sameItem(a: string, b: string): boolean {
  const x = itemKey(a);
  const y = itemKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return long.startsWith(`${short} `) && (short.includes(" ") || short.length >= 8);
}

/** The items an order has, with the new ones added: one already there under a longer or shorter name isn't added again. */
export function mergeItems(have: string[], incoming: string[]): string[] {
  const out = [...have];
  for (const item of incoming) if (!out.some((i) => sameItem(i, item))) out.push(item);
  return out;
}

const keyOf = normaliseReference;

function daysApart(a: Date, b: Date): number {
  return Math.abs(a.getTime() - b.getTime()) / 86_400_000;
}

/** When it was ordered, else when Athena first saw it. */
function orderedAt(c: MatchCandidate): Date {
  return c.ordered_on ? new Date(`${c.ordered_on}T12:00:00Z`) : new Date(c.created_at);
}

/**
 * The purchase an email is about, and how it matched; null for a new one.
 * Candidates come live first, then newest first, and the first match wins.
 */
export function matchPurchase(email: MatchEmail, candidates: MatchCandidate[]): { candidate: MatchCandidate; how: MatchHow } | null {
  const order = keyOf(email.order_number ?? "");
  const tracking = keyOf(email.tracking_number ?? "");
  const retailer = email.retailer ?? "";

  if (order) {
    const hit = candidates.find((c) => keyOf(c.order_number) === order && (sameRetailer(c.retailer, retailer) || distinctiveOrder(order)));
    if (hit) return { candidate: hit, how: "order" };
  }
  if (tracking) {
    const hit = candidates.find((c) => c.tracking_numbers.some((t) => keyOf(t) === tracking));
    if (hit) return { candidate: hit, how: "tracking" };
  }
  // No order number to go on, on one side or the other: the shop and what's in it.
  const near = candidates.filter(
    (c) => !c.archived && (!order || !c.order_number) && sameShop(c.retailer, retailer) && daysApart(orderedAt(c), email.at) <= MATCH_DAYS,
  );
  const items = (email.items ?? []).filter((i) => itemKey(i));
  if (items.length) {
    const sharing = near.filter((c) => c.items.some((have) => items.some((i) => sameItem(have, i))));
    const open = sharing.filter((c) => !isSettled(c.status));
    const pick = open.length === 1 ? open[0] : !open.length && sharing.length === 1 ? sharing[0] : null;
    return pick ? { candidate: pick, how: "items" } : null;
  }
  if (!order) {
    const waiting = near.filter((c) => !isSettled(c.status) && !c.tracking_numbers.some((t) => keyOf(t)));
    if (waiting.length === 1) return { candidate: waiting[0], how: "only_open" };
  }
  return null;
}

/**
 * Another purchase that's really this one: the email's tracking number is
 * on a purchase Athena made from a carrier's email (the shop's name, or the
 * carrier's, and no order number) before the order's own emails said which
 * order the parcel was. The caller folds it in.
 */
export function strayParcel(email: MatchEmail, matched: MatchCandidate, candidates: MatchCandidate[]): MatchCandidate | null {
  const tracking = keyOf(email.tracking_number ?? "");
  if (!tracking) return null;
  const order = keyOf(matched.order_number);
  return (
    candidates.find(
      (c) =>
        c.id !== matched.id &&
        !c.archived &&
        !c.owners &&
        c.tracking_numbers.some((t) => keyOf(t) === tracking) &&
        // A different order number is a different order, whatever the tracking says.
        (!c.order_number || keyOf(c.order_number) === order),
    ) ?? null
  );
}

/**
 * The other orders in the same parcel: a shop can pack two orders in one box,
 * so their own emails give one tracking number. Each stays its own purchase,
 * but a carrier's email about that parcel (its tracking number and no order
 * number, or one that isn't theirs) moves them all on. Live ones only.
 */
export function sameParcel(email: MatchEmail, matched: MatchCandidate, candidates: MatchCandidate[]): MatchCandidate[] {
  const tracking = keyOf(email.tracking_number ?? "");
  if (!tracking) return [];
  // An email naming the order it matched is about that order, even if its parcel holds another.
  const order = keyOf(email.order_number ?? "");
  if (order && keyOf(matched.order_number) === order) return [];
  return candidates.filter(
    (c) =>
      c.id !== matched.id &&
      !c.archived &&
      !!c.order_number &&
      keyOf(c.order_number) !== keyOf(matched.order_number) &&
      c.tracking_numbers.some((t) => keyOf(t) === tracking),
  );
}
