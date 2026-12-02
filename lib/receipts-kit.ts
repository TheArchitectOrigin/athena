/**
 * Reading a receipt email: what a source's receipts.ts parser (sources/<id>/receipts.ts) builds on, and the generic
 * reading every declared sender gets when its source has no parser of its own. Pure: no registry, no storage.
 * lib/receipts.ts finds the sender and calls the parser; lib/receipts-save.ts writes what comes back.
 *
 * A receipt has a kind (lib/sources/types.ts ReceiptKind):
 *  - "ride": pick-up and drop-off, each a time with its place; minutes; the fare.
 *  - "takeaway": the restaurant, the dishes (names only), the order's status; the total.
 *  - "order": the merchant, the items; the total.
 * Every receipt has a ref to dedupe by (an order number, a ride id); one without is not a receipt.
 */

import { addDays, zonedParts, zonedToInstant } from "./dates";
import { defineSource, receiptService, type ReceiptKind, type ReceiptSender, type ReceiptsMeta } from "./sources/types";

/** One email as a collection run reads it. */
export interface ReceiptEmail {
  /** The thread or message id. */
  id: string;
  /** The From header: "Example Rides <receipts@rides.example.com>". */
  from: string;
  subject: string;
  /** When it was sent, ISO 8601. */
  date: string;
  /** The body, plain text or HTML. */
  text: string;
}

export interface Money {
  /** Minor units (pence). */
  minor: number;
  currency: "GBP" | "EUR" | "USD";
}

export interface Ride {
  type: "ride";
  /** The sender's service id (receiptService): what the day's entry is from. */
  service: string;
  ref: string;
  /** The day, in the owner's zone. */
  day: string;
  /** Pick-up and drop-off, ISO instants, when the receipt gives the times. */
  start?: string;
  end?: string;
  minutes?: number;
  /** The receipt's own words for pick-up and drop-off: sealed, never shown. */
  from?: string;
  to?: string;
  amount?: Money;
}

export type FoodStatus = "ordered" | "out_for_delivery" | "delivered" | "cancelled" | "refunded";

export interface FoodOrder {
  type: "food";
  service: string;
  ref: string;
  day: string;
  /** When it was ordered, ISO. */
  at?: string;
  restaurant?: string;
  /** Dish names, without prices or quantities. */
  items: string[];
  status: FoodStatus;
  amount?: Money;
}

export interface Order {
  type: "order";
  service: string;
  ref: string;
  day: string;
  at?: string;
  /** Who it was bought from, when the email names them. */
  merchant?: string;
  items: string[];
  amount?: Money;
}

export type Receipt = Ride | FoodOrder | Order;

/** What a reading gets: the email, its body as lines of text, the owner's zone, and every sender's name. */
export interface ReceiptContext {
  email: ReceiptEmail;
  /** The body as lines of text (bodyText). */
  text: string;
  tz: string;
  /** Every declared sender's name: never a restaurant or merchant ("Uber", "Deliveroo"). */
  services: string[];
}

/**
 * A source's own reading of its receipts (sources/<id>/receipts.ts). Each part is optional: what's left out is the
 * generic reading.
 */
export interface ReceiptParser {
  /**
   * Which of the source's senders an email is from (`senders`: those at its From address's domain), or null to turn
   * it away: another of the service's products, a promotion. Defaults to the first.
   */
  sender?(email: Pick<ReceiptEmail, "from" | "subject" | "text">, senders: ReceiptSender[]): ReceiptSender | null;
  /** The receipt's id, when it isn't on an order number or ride id line (refIn). */
  ref?(text: string): string | undefined;
}

// ---------- Text ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", middot: "·", bull: "•", times: "×", rsquo: "'", lsquo: "'", ndash: "–", mdash: "—" };

/** An HTML body as lines of text; plain text passes through with its lines. */
export function bodyText(raw: string): string {
  let s = raw.replace(/\r\n?/g, "\n");
  if (/<(?:html|body|table|div|p|br|td)\b/i.test(s)) {
    s = s
      .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, " ")
      // A link keeps its address: some services' order ids are only in the href.
      .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, " $2 $1 ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|tr|li|h[1-6]|table)>/gi, "\n")
      .replace(/<\/t[dh]>/gi, "  ")
      .replace(/<[^>]+>/g, " ");
  }
  s = s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
  return s
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]{3,}/g, "  ").trim())
    .filter(Boolean)
    .join("\n");
}

const lines = (text: string) => text.split("\n");

/** Whether a From header's address is at `domain` or a subdomain of it: "noreply@mail.example.com" is at example.com. */
export function fromDomain(from: string, domain: string): boolean {
  const at = /@([\w.-]+)\s*>?\s*$/.exec(from.trim());
  const host = at?.[1].toLowerCase().replace(/\.$/, "");
  const d = domain.toLowerCase();
  return !!host && (host === d || host.endsWith(`.${d}`));
}

// ---------- Figures, dates and times ----------

const CURRENCY: Record<string, Money["currency"]> = { "£": "GBP", "€": "EUR", $: "USD" };
const AMOUNT = /(-)?([£€$])\s?(\d{1,5}(?:[.,]\d{3})*(?:[.,]\d{2})?)(?!\d)/;

function money(s: string): Money | undefined {
  const m = AMOUNT.exec(s);
  if (!m || m[1]) return undefined;
  // "1,234.50" and "1.234,50": the separator before the last two digits is the decimal point.
  const decimal = /[.,](\d{2})$/.exec(m[3]);
  const whole = (decimal ? m[3].slice(0, -3) : m[3]).replace(/[.,]/g, "");
  const value = Number(`${whole}.${decimal ? decimal[1] : "00"}`);
  return Number.isFinite(value) ? { minor: Math.round(value * 100), currency: CURRENCY[m[2]] } : undefined;
}

/** The total paid: the last "Total" line with an amount ("Total £14.82", "Total charged £12.40"). Never "Subtotal". */
export function totalOf(text: string): Money | undefined {
  let found: Money | undefined;
  for (const l of lines(text)) {
    if (/^(?:order\s+)?total\b(?!\s*(?:distance|time|duration))/i.test(l) || /^amount (?:paid|charged)\b/i.test(l)) found = money(l) ?? found;
  }
  return found;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const pad = (n: number) => String(n).padStart(2, "0");

/** The first full date the text gives ("6 November 2026", "November 6, 2026"), as YYYY-MM-DD. */
export function dateIn(text: string): string | undefined {
  const dmy = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}\\.?,?\\s+(\\d{4})\\b`, "i").exec(text);
  const mdy = new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i").exec(text);
  const pick = dmy && (!mdy || dmy.index <= mdy.index) ? { d: dmy[1], m: dmy[2], y: dmy[3] } : mdy ? { d: mdy[2], m: mdy[1], y: mdy[3] } : null;
  if (!pick) return undefined;
  const month = MONTHS.findIndex((x) => x.startsWith(pick.m.toLowerCase().slice(0, 3))) + 1;
  const day = Number(pick.d);
  if (!month || day < 1 || day > 31) return undefined;
  return `${pick.y}-${pad(month)}-${pad(day)}`;
}

const TIME_RE = /\b(\d{1,2})[:.](\d{2})\s*([ap]\.?m\.?)?(?![\d:])/i;

/** A clock time in the text as HH:MM, 24-hour ("9:40 pm" → "21:40"). */
export function timeIn(text: string): string | undefined {
  const m = TIME_RE.exec(text);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.[0].toLowerCase();
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  if (h > 23 || min > 59) return undefined;
  return `${pad(h)}:${pad(min)}`;
}

/**
 * The day a receipt is about, and a clock time on it as an instant. The day
 * is the date the receipt prints, else the email's own day; a time later
 * than the email was sent (a 23:50 ride receipted at 00:10) is the day before.
 */
function dayAndTime(text: string, sent: Date, tz: string, time?: string): { day: string; at?: string } {
  const sentLocal = zonedParts(sent, tz);
  const printed = dateIn(text);
  let day = printed ?? sentLocal.date;
  if (!printed && time && time > sentLocal.time) day = addDays(day, -1);
  return { day, ...(time ? { at: zonedToInstant(day, time, tz).toISOString() } : {}) };
}

// ---------- Refs ----------

/** The receipt's own id from an "Order number", "Ride ID" or "Booking ID" line, or "Order #1234". */
export function refIn(text: string): string | undefined {
  const labelled = /\b(?:order\s*(?:number|no\.?|id|#)|ride\s*(?:id|number)|trip\s*(?:id|number)|booking\s*(?:id|number))\s*[:#]?\s*#?\s*([A-Z0-9][A-Z0-9-]{2,40})\b/i.exec(text);
  if (labelled) return labelled[1].toUpperCase();
  const hash = /\border\s+#\s?([A-Z0-9-]{3,40})\b/i.exec(text);
  return hash ? hash[1].toUpperCase() : undefined;
}

// ---------- Rides ----------

/** "21:40", "21:40 · 12 Example Road", "9:40 PM | Covent Garden": a time and, maybe, the place on the same line. */
const STOP_LINE = /^(?:(?:pick-?\s?up|drop-?\s?off|from|to|start|end)\s*[:·|-]?\s*)?(\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?)?)\s*(?:[·|•,-]\s*(.+))?$/i;

/** Pick-up and drop-off as the receipt lists them: each a time with the address on the same or the next line. */
export function stopsOf(text: string): Array<{ time: string; place?: string }> {
  const ls = lines(text);
  const out: Array<{ time: string; place?: string }> = [];
  for (let i = 0; i < ls.length; i++) {
    const m = STOP_LINE.exec(ls[i]);
    if (!m) continue;
    const time = timeIn(m[1]);
    if (!time) continue;
    let place = m[2]?.trim();
    const next = ls[i + 1];
    if (!place && next && !STOP_LINE.test(next) && /[a-z]{3}/i.test(next) && !AMOUNT.test(next)) place = next;
    // A time with no place is a payment or a footer line, not a stop.
    if (!place || AMOUNT.test(place)) continue;
    out.push({ time, place });
  }
  return out;
}

function minutesBetween(a: string, b: string): number {
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  const d = bh * 60 + bm - (ah * 60 + am);
  return d < 0 ? d + 1440 : d;
}

function readRide(service: string, ref: string, email: ReceiptEmail, text: string, tz: string): Ride {
  const stops = stopsOf(text);
  const pick = stops[0];
  const drop = stops.length > 1 ? stops[stops.length - 1] : undefined;
  const { day, at } = dayAndTime(text, new Date(email.date), tz, pick?.time);
  const said = /(?:duration|trip time|ride time)?\s*(\d{1,3})\s*(?:min|mins|minutes)\b/i.exec(lines(text).find((l) => /\b\d{1,3}\s*min/i.test(l) && /(mile|km|duration|trip|ride|\|)/i.test(l)) ?? "");
  const minutes = said ? Number(said[1]) : pick && drop ? minutesBetween(pick.time, drop.time) : undefined;
  const ride: Ride = { type: "ride", service, ref, day };
  if (at) ride.start = at;
  if (at && drop) ride.end = new Date(Date.parse(at) + minutesBetween(pick!.time, drop.time) * 60_000).toISOString();
  if (minutes && minutes > 0 && minutes < 600) ride.minutes = minutes;
  if (pick?.place) ride.from = pick.place;
  if (drop?.place) ride.to = drop.place;
  const amount = totalOf(text);
  if (amount) ride.amount = amount;
  return ride;
}

// ---------- Takeaways and orders ----------

const NOT_ITEM = /^(?:sub-?total|total|delivery|service|small order|bag|tip|rider tip|promotion|discount|offer|credit|vat|fees?)\b/i;

/** Dish or item lines: "1x Pad Thai £11.95", "2 × Garlic Naan  £9.00", "1  Chicken Ruby  £13.90". Names only. */
export function itemsOf(text: string): string[] {
  const out: string[] = [];
  for (const l of lines(text)) {
    const m = /^(\d{1,2})\s*(?:[x×]\s*|\s{2,}|\s)(.+?)\s{1,}-?[£€$]\s?\d/i.exec(l);
    if (!m) continue;
    const name = m[2]
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!name || NOT_ITEM.test(name) || out.includes(name)) continue;
    out.push(name);
  }
  return out.slice(0, 20);
}

const MERCHANT: RegExp[] = [
  /\byou ordered from\s+(.+?)[.!]?$/im,
  /\breceipt for\s+(.+?)[.!]?$/im,
  /^(?:restaurant|from)\s*:\s*(.+)$/im,
  /\border from\s+(.+?)(?:\s+(?:was|is|has|will)\b|[.!]|$)/im,
  /(?:^|[.!]\s+)(.+?)\s+has (?:received|accepted|got) your order\b/im,
  /(?:^|[.!]\s+)(.+?)\s+(?:has your order|is (?:preparing|making) your (?:order|food))\b/im,
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The restaurant's or merchant's name, from the body or the subject ("Order confirmation from Mamma Mia Pizzeria").
 * Never a service that sends receipts (`services`), and never "we" or "you".
 */
export function merchantOf(text: string, subject: string, services: string[] = []): string | undefined {
  const notName = new RegExp(`\\b(?:${[...services.map((s) => escape(s.toLowerCase())), "we", "you"].join("|")})\\b`, "i");
  for (const re of MERCHANT) {
    const m = re.exec(text);
    const name = m?.[1]?.replace(/^(?:thanks for your order,?\s+\w+[.!]\s*)/i, "").trim();
    if (name && name.length <= 80 && !notName.test(name)) return name;
  }
  const s = /\b(?:order|food) (?:confirmation )?from\s+(.+?)(?:\s+is\b|[.!]|$)/i.exec(subject);
  return s?.[1]?.trim() || undefined;
}

/** A takeaway email's status, from its subject: placed, on its way, delivered. */
export function foodStatusOf(subject: string, text: string): FoodStatus {
  const s = `${subject}\n${text.slice(0, 400)}`;
  if (/\brefund/i.test(s)) return "refunded";
  if (/\bcancel+ed\b/i.test(s)) return "cancelled";
  if (/\bdelivered\b|\benjoy your (?:meal|food|order)\b|\bhas arrived\b/i.test(subject)) return "delivered";
  if (/\bon (?:its|the) way\b|\bout for delivery\b|\bheading (?:your way|to you)\b/i.test(s)) return "out_for_delivery";
  if (/\bdelivered (?:at|to)\b/i.test(text) && /\breceipt\b/i.test(s)) return "delivered";
  return "ordered";
}

const PLACED = /\b(?:order\s+placed|placed\s+at|ordered\s+at|order\s+time)\s*:?\s*([^\n]+)/i;

/** When an order was placed: the "Order placed" line's date and time, else when the email was sent. */
function placedAt(email: ReceiptEmail, text: string, tz: string): { day: string; at?: string } {
  const placed = PLACED.exec(text)?.[1] ?? "";
  const sent = new Date(email.date);
  const time = timeIn(placed) ?? zonedParts(sent, tz).time;
  return dayAndTime(dateIn(placed) ? placed : text, sent, tz, time);
}

function readFood(service: string, ref: string, ctx: ReceiptContext): FoodOrder | null {
  const { email, text, tz } = ctx;
  const { day, at } = placedAt(email, text, tz);
  const order: FoodOrder = { type: "food", service, ref, day, items: itemsOf(text), status: foodStatusOf(email.subject, text) };
  if (at) order.at = at;
  const restaurant = merchantOf(text, email.subject, ctx.services);
  if (restaurant) order.restaurant = restaurant;
  const amount = totalOf(text);
  if (amount) order.amount = amount;
  // A status email with nothing to go on (no dishes, no restaurant, no total) isn't worth a write.
  if (!order.items.length && !order.restaurant && !order.amount && order.status === "ordered") return null;
  return order;
}

function readOrder(service: string, ref: string, ctx: ReceiptContext): Order | null {
  const { email, text, tz } = ctx;
  const { day, at } = placedAt(email, text, tz);
  const order: Order = { type: "order", service, ref, day, items: itemsOf(text) };
  if (at) order.at = at;
  const merchant = merchantOf(text, email.subject, ctx.services);
  if (merchant) order.merchant = merchant;
  const amount = totalOf(text);
  if (amount) order.amount = amount;
  if (!order.items.length && !order.amount) return null;
  return order;
}

/**
 * The generic reading of a receipt from `sender`, by its kind: the total, the date, the merchant or restaurant, a
 * ride's stops. `ref` defaults to the email's order number or ride id; with none, it isn't a receipt.
 */
export function readReceipt(ctx: ReceiptContext, sender: ReceiptSender, ref: string | undefined = refIn(ctx.text)): Receipt | null {
  if (!ref) return null;
  const service = receiptService(sender);
  const kind: ReceiptKind = sender.kind;
  if (kind === "ride") return readRide(service, ref, ctx.email, ctx.text, ctx.tz);
  if (kind === "takeaway") return readFood(service, ref, ctx);
  return readOrder(service, ref, ctx);
}

/**
 * Declare a source whose only part is its receipts: no account, nothing to sign in to. Its receipts arrive in the
 * owner's email; Athena never contacts it.
 */
export function defineReceiptSource<const M extends { id: string; label: string; order: number; regions: "*" | string[]; receipts: ReceiptsMeta }>(m: M) {
  return defineSource({
    ...m,
    tagline: `Receipts from ${m.label}, read from your email`,
    icon: "bag",
    category: "other",
    url: "",
    auth: "none",
    scope: "",
    readTools: [],
    recipes: [],
    hosts: [],
    account: false,
    connections: [{ id: "email", auth: "none", via: "public", provides: [] }],
    capabilities: {},
    help: `Athena reads ${m.label}'s receipts from your email. It never contacts ${m.label}.`,
  });
}

/** An instant's clock time in the owner's zone, "21:40". */
export const zonedClock = (iso: string, tz: string): string => zonedParts(new Date(iso), tz).time;
