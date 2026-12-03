/**
 * Receipts from email: rides, takeaways and orders, from the senders sources declare (a manifest's `receipts`;
 * sources/general/receipts.ts for those with no folder of their own).
 *
 * Pure: reads one email's text and says what it was. The sender is found by
 * the From address's domain; its source's parser (sources/<id>/receipts.ts)
 * reads it, or the generic reading does (lib/receipts-kit.ts).
 * lib/receipts-save.ts writes it (a Day entry, a purchase for a takeaway or
 * an order, and sealed rows for the fare or total and a ride's addresses).
 *
 * What goes where:
 *  - A ride is an "other" Day entry, like a TfL journey: title from and to
 *    (a known Place's name, or a named spot like "Covent Garden"; never a
 *    street address), subtitle the time and minutes, group "Rides".
 *  - A takeaway is an "other" Day entry: "Takeaway from Dishoom", subtitle
 *    the time and the dishes in short, group "Takeaway"; and a purchase with
 *    the restaurant as retailer, the dishes as items and no prices.
 *  - An order is a purchase: the merchant, the items, no prices.
 *  - The fare or total, and a ride's full pick-up and drop-off addresses,
 *    only ever go to sealed rows (sealedAmount, sealedRide).
 *
 * Dedupe: every receipt has a ref (a trip or order id, an order number). The
 * entry's external_id, the purchase's order number and the sealed rows' keys
 * are all that ref, so the same receipt read twice, or a takeaway's later
 * emails, change one thing.
 */

import type { EntryInput } from "./days";
import { regionPack } from "./region";
import { SOURCE_MANIFESTS } from "../sources/index";
import { bodyText, fromDomain, readReceipt, refIn, zonedClock, type FoodOrder, type FoodStatus, type Money, type Order, type Receipt, type ReceiptEmail, type ReceiptParser, type Ride } from "./receipts-kit";
import { receiptService, storageKeyOf, type ReceiptSender } from "./sources/types";

export { bodyText, dateIn, itemsOf, merchantOf, refIn, stopsOf, timeIn, totalOf } from "./receipts-kit";
export type { FoodOrder, FoodStatus, Money, Order, Receipt, ReceiptEmail, Ride } from "./receipts-kit";

/** A Place in the Library, for naming a ride's ends. */
export interface PlaceRef {
  id: string;
  name: string;
  address?: string;
}

export const RIDES_GROUP = "Rides";
export const TAKEAWAY_GROUP = "Takeaway";

// ---------- Which sender ----------

interface ReceiptSource {
  senders: ReceiptSender[];
  parse?: ReceiptParser;
}

let registry: { sources: ReceiptSource[]; names: Map<string, string>; owners: Map<string, string> } | undefined;

/** Every source's receipts, in the registry's order; `owners`: each service's source (its storage key). */
function receiptSources(): { sources: ReceiptSource[]; names: Map<string, string>; owners: Map<string, string> } {
  if (!registry) {
    const withReceipts = SOURCE_MANIFESTS.flatMap((m) => (m.receipts ? [{ id: m.id, receipts: m.receipts as ReceiptSource }] : []));
    const sources = withReceipts.map((m) => m.receipts);
    registry = {
      sources,
      names: new Map(sources.flatMap((r) => r.senders.map((s) => [receiptService(s), s.name] as const))),
      owners: new Map(withReceipts.flatMap((m) => m.receipts.senders.map((s) => [receiptService(s), storageKeyOf(m.id)] as const))),
    };
  }
  return registry;
}

/** The source a receipt's service is declared by ("ubereats" → "uber"), as its storage key; null when none is. */
export const receiptSourceOf = (service: string): string | null => receiptSources().owners.get(service) ?? null;

const domains = (s: ReceiptSender) => (Array.isArray(s.from) ? s.from : [s.from]);

/** The source whose senders the From address is at, and those senders. */
function senderOf(from: string): { source: ReceiptSource; senders: ReceiptSender[] } | null {
  for (const source of receiptSources().sources) {
    const senders = source.senders.filter((s) => domains(s).some((d) => fromDomain(from, d)));
    if (senders.length) return { source, senders };
  }
  return null;
}

/** Every declared sender's name, for the receipt tool's description: "Bolt", "Deliveroo". */
export const receiptSenderNames = (): string[] => [...receiptSources().names.values()];

/** How the owner sees a receipt's service: "Uber Eats". */
export const serviceName = (service: string): string => receiptSources().names.get(service) ?? service;

/** The sender an email is from, with its source's parser; null when it's not a declared sender or its parser turns it away. */
function readerFor(email: Pick<ReceiptEmail, "from" | "subject" | "text">): { sender: ReceiptSender; parse?: ReceiptParser } | null {
  const found = senderOf(email.from);
  if (!found) return null;
  const sender = found.source.parse?.sender ? found.source.parse.sender(email, found.senders) : found.senders[0];
  return sender ? { sender, parse: found.source.parse } : null;
}

/** What a receipt email was, or null: not from a declared sender, a newsletter or a promotion, or a receipt without an id to dedupe by. */
export function parseReceipt(email: ReceiptEmail, opts: { tz: string }): Receipt | null {
  if (Number.isNaN(Date.parse(email.date))) return null;
  const text = bodyText(email.text);
  const reader = readerFor({ ...email, text });
  if (!reader) return null;
  const ctx = { email, text, tz: opts.tz, services: [...receiptSources().names.values()] };
  return readReceipt(ctx, reader.sender, reader.parse?.ref?.(text) ?? refIn(text));
}

/** The service a receipt is from (receiptService: "ubereats"), or null. */
export function serviceOf(email: Pick<ReceiptEmail, "from" | "subject" | "text">): string | null {
  const reader = readerFor({ ...email, text: bodyText(email.text) });
  return reader ? receiptService(reader.sender) : null;
}

/** Short order numbers repeat (some are a few digits): those carry the day, so two orders never share an entry. */
export const entryRef = (r: Pick<Receipt, "ref" | "day">) => (r.ref.length < 8 ? `${r.day}:${r.ref}` : r.ref);

// ---------- What the day shows ----------

const STREET = /\b(?:road|rd|street|st|lane|ln|avenue|ave|close|crescent|drive|dr|grove|gardens|terrace|place|way|mews|court|square|row|walk|hill|park|rise|vale|view)\.?$/i;
const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const ABBREVIATION: Record<string, string> = { rd: "road", st: "street", ave: "avenue", av: "avenue", ln: "lane", cl: "close", cres: "crescent", dr: "drive", gdns: "gardens", gr: "grove", pl: "place", sq: "square", ter: "terrace", terr: "terrace" };
const street = (s: string) => fold(s).split(" ").map((w) => ABBREVIATION[w] ?? w).join(" ");

/** The first line of an address, without its house number: "12 Example Road, London N1 2AB" → "example road". */
function firstLine(address: string): string {
  return street(address.split(",")[0].replace(/^\s*(?:flat|apt|apartment|unit)\s+\S+\s*/i, "").replace(/^\s*\d+[a-z]?\b\s*/i, ""));
}

/** The known Place a receipt's address is: same postcode and street, or a Place named what the receipt names. */
export function placeFor(address: string | undefined, places: PlaceRef[]): PlaceRef | null {
  if (!address) return null;
  const code = regionPack().postcode;
  const pc = code?.exec(address);
  const head = fold(address.split(",")[0]);
  for (const p of places) {
    if (fold(p.name) === head) return p;
    if (!p.address) continue;
    const ppc = code?.exec(p.address);
    if (pc && ppc && `${pc[1]}${pc[2]}`.toUpperCase() === `${ppc[1]}${ppc[2]}`.toUpperCase() && firstLine(p.address) === firstLine(address)) return p;
  }
  return null;
}

/**
 * What a ride's end is called on the day: a known Place's name, or a named
 * spot the receipt gives ("Covent Garden", "King's Cross St. Pancras").
 * Never a street address: one with a house number or a street word is left
 * out, so a home address never shows on a day.
 */
export function endName(address: string | undefined, places: PlaceRef[]): string | null {
  if (!address) return null;
  const known = placeFor(address, places);
  if (known) return known.name;
  const head = address.split(",")[0].trim();
  if (!head || head.length > 48 || /\d/.test(head) || STREET.test(head) || regionPack().postcode?.test(head)) return null;
  return head;
}

const clock = (iso: string | undefined, tz: string) => (iso ? zonedClock(iso, tz) : null);

/** A ride as a Day entry: "Home → Covent Garden", "21:40 · 22 min". The fare and the addresses stay out. */
export function rideEntry(r: Ride, places: PlaceRef[], tz: string): EntryInput {
  const from = endName(r.from, places);
  const to = endName(r.to, places);
  const title = from && to && from !== to ? `${from} → ${to}` : to ? `Ride to ${to}` : from ? `Ride from ${from}` : "Ride";
  const sub = [clock(r.start, tz), r.minutes ? `${r.minutes} min` : null].filter(Boolean).join(" · ");
  return {
    kind: "other",
    source: r.service,
    external_id: entryRef(r),
    title,
    ...(sub ? { subtitle: sub } : {}),
    ...(r.start ? { at: r.start } : {}),
    ...(r.minutes ? { minutes: r.minutes } : {}),
    group: RIDES_GROUP,
  };
}

/** Short enough for one line at phone width: "Pad Thai and Chicken Satay", "Chicken Ruby and 2 more". */
export function dishes(items: string[], max = 2): string {
  if (!items.length) return "";
  if (items.length <= max) return items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  return `${items.slice(0, max - 1).join(", ")} and ${items.length - (max - 1)} more`;
}

/** A food order as a Day entry: "Takeaway from Dishoom", "19:21 · Chicken Ruby and 2 more". No total. */
export function foodEntry(o: FoodOrder, tz: string): EntryInput | null {
  if (!o.restaurant) return null;
  const sub = [clock(o.at, tz), dishes(o.items)].filter(Boolean).join(" · ");
  return {
    kind: "other",
    source: o.service,
    external_id: entryRef(o),
    title: `Takeaway from ${o.restaurant}`,
    ...(sub ? { subtitle: sub } : {}),
    ...(o.at ? { at: o.at } : {}),
    group: TAKEAWAY_GROUP,
  };
}

/** A food order as a purchase (lib/trips.ts PurchaseInput): the restaurant, the dishes, the app; never the total. */
export function foodPurchase(o: FoodOrder, email: Pick<ReceiptEmail, "date">): {
  retailer: string;
  order_number: string;
  items: string[];
  ordered_on: string;
  status: FoodStatus;
  status_at: string;
  detail: string;
} {
  return {
    retailer: o.restaurant ?? serviceName(o.service),
    order_number: entryRef(o),
    items: o.items,
    ordered_on: o.day,
    status: o.status,
    status_at: new Date(email.date).toISOString(),
    detail: `Through ${serviceName(o.service)}`,
  };
}

/** An order as a purchase: the merchant (or, unnamed, the sender), the items; never the total. */
export function orderPurchase(o: Order, email: Pick<ReceiptEmail, "date">): { retailer: string; order_number: string; items: string[]; ordered_on: string; status: "ordered"; status_at: string } {
  return { retailer: o.merchant ?? serviceName(o.service), order_number: entryRef(o), items: o.items, ordered_on: o.day, status: "ordered", status_at: new Date(email.date).toISOString() };
}

/** What's sealed for a receipt's money: the amount, keyed by its ref. Never anywhere else. */
export function sealedAmount(r: Receipt): { day: string; key: string; value: { service: string; type: Receipt["type"]; minor: number; currency: Money["currency"] } } | null {
  if (!r.amount) return null;
  return { day: r.day, key: `${r.service}:${entryRef(r)}`, value: { service: r.service, type: r.type, minor: r.amount.minor, currency: r.amount.currency } };
}

/** What's sealed for a ride's ends: the receipt's addresses and the Places they are, keyed by its ref. */
export function sealedRide(r: Ride, places: PlaceRef[]): { day: string; key: string; value: { service: string; from?: string; to?: string; from_place?: string; to_place?: string; start?: string; end?: string } } | null {
  if (!r.from && !r.to) return null;
  const fromPlace = placeFor(r.from, places);
  const toPlace = placeFor(r.to, places);
  return {
    day: r.day,
    key: `${r.service}:${entryRef(r)}`,
    value: {
      service: r.service,
      ...(r.from ? { from: r.from } : {}),
      ...(r.to ? { to: r.to } : {}),
      ...(fromPlace ? { from_place: fromPlace.id } : {}),
      ...(toPlace ? { to_place: toPlace.id } : {}),
      ...(r.start ? { start: r.start } : {}),
      ...(r.end ? { end: r.end } : {}),
    },
  };
}
