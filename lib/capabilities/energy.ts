/**
 * The energy capability: a home's meters, their readings and the tariff they're priced at. Pure: the app, the server
 * and the contract kit (energy.test-kit.ts) all read it. Storage and the Days line are in lib/money.ts (HomeDayFigures,
 * sealed 'home' days); pricing in lib/tariff.ts; House in lib/house.ts.
 *
 * Sources. An energy supplier or hub is a source whose manifest lists `energy` under capabilities (EnergyCapability)
 * and whose server module implements EnergyImplementation: open() a reader for the account, which lists its meters,
 * reads each one's intervals, and, when it can, the tariff with its currency. The sync
 * (netlify/lib/connectors/money-sync.ts syncMeter) reads the last few days and a step of history, and resamples every
 * meter's readings to the local half hours House and Days use (energyDays below). Readings typed in by hand are
 * source `manual` (lib/meter-readings.ts), through the same days.
 *
 * Units. Energy is kWh; a gas meter that counts m³ says so (`unit: "m3"`) and the driver converts it (M3_TO_KWH).
 * Prices are the currency's minor units per kWh and per day, as the supplier lists them (pence, cents, öre), with the
 * ISO 4217 code on the tariff.
 */
import { zonedParts, zonedToInstant } from "../dates";
import type { Fuel, Rate, TariffAgreement, TariffStore } from "../tariff";
import { formatMinor, isCurrency, minorDigits } from "./transactions";
import { locale } from "../region";

export type { TariffAgreement, TariffStore, Rate };

// ---------- Days ----------

/** One reading: when it starts (ISO) and what it counted, kWh (or m³ before the driver converts it). */
export interface Reading {
  start: string;
  kwh: number;
}

/** A day at home. Each fuel is there only when its meter is: a gas-only account has no `kwh` or `half_hours`. */
export interface HomeDayFigures {
  /** Electricity. */
  kwh?: number;
  gas_kwh?: number;
  /** Electricity, kWh per local half hour, 48 slots (46 or 50 on clock-change days are folded by local time). */
  half_hours?: number[];
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/** Readings grouped by local day, each day's 48 electricity half hours. null (or none on a day) for a fuel: no figures for it. */
export function homeDays(electric: Reading[] | null, gas: Reading[] | null, tz: string): Map<string, HomeDayFigures> {
  const out = new Map<string, HomeDayFigures>();
  const slot = (r: Reading) => {
    const p = zonedParts(new Date(r.start), tz);
    const [h, m] = p.time.split(":").map(Number);
    return { day: p.date, i: h * 2 + (m >= 30 ? 1 : 0) };
  };
  const ok = (r: Reading) => r.kwh >= 0 && Number.isFinite(Date.parse(r.start));
  for (const r of electric ?? []) {
    if (!ok(r)) continue;
    const { day, i } = slot(r);
    const d: HomeDayFigures = out.get(day) ?? {};
    const hh = d.half_hours ?? Array<number>(48).fill(0);
    hh[i] = round(hh[i] + r.kwh, 3);
    out.set(day, { ...d, kwh: round((d.kwh ?? 0) + r.kwh, 3), half_hours: hh });
  }
  for (const r of gas ?? []) {
    if (!ok(r)) continue;
    const { day } = slot(r);
    const d: HomeDayFigures = out.get(day) ?? {};
    out.set(day, { ...d, gas_kwh: round((d.gas_kwh ?? 0) + r.kwh, 3) });
  }
  return out;
}



// ---------- Meters ----------

/** What a meter measures. `export`: power sent back to the grid (solar); read but not on House yet. */
export const ENERGY_FUELS = ["electricity", "gas", "export"] as const;
export type EnergyFuel = (typeof ENERGY_FUELS)[number];

/** How often a meter reports, in minutes: 15, 30, 60, or a day (1440). */
export const INTERVALS = { "15m": 15, "30m": 30, "60m": 60, "1d": 1440 } as const;
export type IntervalId = keyof typeof INTERVALS;

export interface EnergyMeter {
  /** The source's own id for the meter: opaque, stable. */
  id: string;
  fuel: EnergyFuel;
  /** What a reading counts. */
  unit: "kWh" | "m3";
  /** Minutes each reading covers. */
  interval: number;
}

/**
 * Gas: m³ to kWh with the UK's usual figures (volume correction 1.02264, calorific value 39.5 MJ/m³, ÷ 3.6). A
 * supplier elsewhere whose meters count m³ needs its own country's figures here, by region.
 */
export const M3_TO_KWH = (1.02264 * 39.5) / 3.6;

// ---------- What a manifest says ----------

/** What a source's manifest says under capabilities.energy. */
export interface EnergyCapability {
  /** The fuels its meters can measure. */
  fuels: EnergyFuel[];
  /** How often its meters report. */
  interval: IntervalId;
  /** It reads the tariff and its prices (`tariff()`), so House can show costs. */
  tariff?: boolean;
}

/** What's wrong with a manifest's capabilities.energy, in words; empty when it's right. */
export function energyCapabilityProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ['capabilities.energy: say which fuels and how often, as { fuels: ["electricity"], interval: "30m" }'];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (!["fuels", "interval", "tariff"].includes(k)) out.push(`capabilities.energy: unknown field ${k}`);
  if (!Array.isArray(o.fuels) || !o.fuels.length || o.fuels.some((f) => !(ENERGY_FUELS as readonly unknown[]).includes(f))) out.push(`capabilities.energy.fuels: one or more of ${ENERGY_FUELS.join(", ")}`);
  if (typeof o.interval !== "string" || !(o.interval in INTERVALS)) out.push(`capabilities.energy.interval: one of ${Object.keys(INTERVALS).join(", ")}`);
  if (o.tariff !== undefined && typeof o.tariff !== "boolean") out.push("capabilities.energy.tariff: true or false");
  return out;
}

// ---------- What a source implements (sources/<id>/server.ts) ----------

/** An open account: its meters, their readings, and the tariff. Server only; never offered to Claude. */
export interface EnergyReader {
  meters(): Promise<EnergyMeter[]>;
  /**
   * Every reading that starts in [after, before) (ISO instants), all pages, in the meter's unit, oldest first. A read
   * that fails throws; it never returns an empty list.
   */
  readings(meter: EnergyMeter, w: { after: string; before: string }): Promise<Reading[]>;
  /** The tariff and its prices back to `since` (YYYY-MM-DD), or null when the account can't say (no account number). */
  tariff?(w: { today: string; since: string }): Promise<TariffStore | null>;
}

export interface EnergyImplementation {
  /** Opens the account with its address and key or tokens. */
  open(connector: { id: string; url: string; provider: string }, secrets: { token?: string; tokens?: unknown }, ctx: { tz: string }): Promise<EnergyReader>;
  /**
   * What the tariff is read for, from the account as set up (Octopus: the account number in the address), or null
   * when it can't read one. The sync reads the tariff again when this changes, and at most once a day otherwise; it's
   * kept as TariffStore.account. Pure.
   */
  tariffKey?(connector: { url: string }): string | null;
}

// ---------- The driver's resampling ----------

const HALF_HOUR = 1_800_000;

/**
 * A reading spread over the half hours it covers, in proportion: an hourly reading becomes two, a 15-minute reading
 * a part of one. Half hours start on the hour and the half hour.
 */
export function toHalfHours(r: Reading, minutes: number): Reading[] {
  const start = Date.parse(r.start);
  if (!Number.isFinite(start) || !(r.kwh >= 0)) return [];
  const end = start + minutes * 60_000;
  const out: Reading[] = [];
  for (let t = Math.floor(start / HALF_HOUR) * HALF_HOUR; t < end; t += HALF_HOUR) {
    const overlap = Math.min(end, t + HALF_HOUR) - Math.max(start, t);
    if (overlap > 0) out.push({ start: new Date(t).toISOString(), kwh: (r.kwh * overlap) / (minutes * 60_000) });
  }
  return out;
}

/** Each meter's readings as local days: electricity by half hour (summed across meters), gas by day. Export is left out. */
export function resampleDays(series: Array<{ meter: EnergyMeter; readings: Reading[] }>, tz: string): Map<string, HomeDayFigures> {
  const kwh = (m: EnergyMeter, r: Reading): Reading => (m.unit === "m3" ? { ...r, kwh: r.kwh * M3_TO_KWH } : r);
  const electric = series.filter((s) => s.meter.fuel === "electricity");
  const gas = series.filter((s) => s.meter.fuel === "gas");
  // A daily electricity meter has no half hours: its days carry kWh only.
  const daily = electric.filter((s) => s.meter.interval >= 1440);
  const out = homeDays(
    electric.length > daily.length ? electric.filter((s) => s.meter.interval < 1440).flatMap((s) => s.readings.flatMap((r) => toHalfHours(kwh(s.meter, r), s.meter.interval))) : null,
    gas.length ? gas.flatMap((s) => s.readings.map((r) => kwh(s.meter, r))) : null,
    tz,
  );
  for (const r of daily.flatMap((s) => s.readings.map((x) => kwh(s.meter, x)))) {
    const date = zonedParts(new Date(r.start), tz).date;
    const d = out.get(date) ?? {};
    if (!d.half_hours) out.set(date, { ...d, kwh: Math.round(((d.kwh ?? 0) + r.kwh) * 1000) / 1000 });
  }
  return out;
}

/** Every meter's days in [after, before) by local date, read and resampled. Days with no readings aren't in the map. */
export async function energyDays(reader: EnergyReader, after: string, before: string, tz: string): Promise<Map<string, HomeDayFigures>> {
  const from = zonedToInstant(after, "00:00", tz).toISOString();
  const to = zonedToInstant(before, "00:00", tz).toISOString();
  const series: Array<{ meter: EnergyMeter; readings: Reading[] }> = [];
  for (const meter of await reader.meters()) if (meter.fuel !== "export") series.push({ meter, readings: await reader.readings(meter, { after: from, before: to }) });
  return resampleDays(series, tz);
}

// ---------- Prices for people ----------

/** The minor unit's own sign, where people write prices in it: "24.5p", "31.2c". */
const MINOR_SIGN: Record<string, string> = { GBP: "p", EUR: "c", IEP: "p", USD: "¢", CAD: "¢", AUD: "c", NZD: "c" };

/** Is the tariff's currency one Athena can show? A store sealed before currency was kept came from Octopus, in pence. */
export const tariffCurrency = (store: Pick<TariffStore, "currency"> | null | undefined): string => (store?.currency && isCurrency(store.currency) ? store.currency : "GBP");

/** An amount of minor units for people, as a bill shows it: "38p", "£1.42", "€1.42", "JP¥120". */
export function priceWords(minor: number, currency: string): string {
  const sign = MINOR_SIGN[currency];
  if (sign && Math.abs(minor) < 10 ** minorDigits(currency)) return `${Math.round(minor)}${sign}`;
  return formatMinor(Math.round(minor), currency);
}

/** A whole amount, rounded to the main unit: "£1,234", "€86". */
export const wholePrice = (minor: number, currency: string): string => formatMinor(minor, currency, { whole: true });

/** A unit price per kWh or per day, one decimal of the minor unit where it has one: "24.5p", "31.2c", "JP¥31.2". */
export function unitPriceWords(minor: number, currency: string): string {
  const r = Math.round(minor * 10) / 10;
  const text = Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1);
  const sign = MINOR_SIGN[currency];
  if (sign) return `${text}${sign}`;
  const digits = minorDigits(currency);
  try {
    return new Intl.NumberFormat(locale(), { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: digits + 1 }).format(r / 10 ** digits);
  } catch {
    return `${text} ${currency}`;
  }
}

/** The currency's sign alone, for "In £", "In €". */
export function currencySign(currency: string): string {
  try {
    return new Intl.NumberFormat(locale(), { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

export type { Fuel };
