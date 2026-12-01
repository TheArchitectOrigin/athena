/**
 * Local days for services that keep one record per day (Oura, Withings, Polar): a tool's window as days, paged
 * newest first. Server only.
 */
import { zonedParts } from "../../../lib/dates";
import { ToolInputError } from "../../../netlify/lib/connectors/google-api";
import { decodeCursor, encodeCursor, windowOf } from "../../../netlify/lib/connectors/lifelog-b-http";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const MAX_DAYS = 62;

/** The local days a window covers, first and last inclusive. No window: the last 7 days, today included. */
export function daysOf(args: Record<string, unknown>, tz: string): { from: string; to: string } {
  const w = windowOf(args, tz);
  const today = zonedParts(new Date(), tz).date;
  const to = w.before !== undefined ? zonedParts(new Date(w.before - 1), tz).date : today;
  const from = w.after !== undefined ? zonedParts(new Date(w.after), tz).date : addDays(to, -6);
  if (Date.parse(to) - Date.parse(from) > MAX_DAYS * 86_400_000) throw new ToolInputError(`Ask for ${MAX_DAYS} days or fewer at a time`);
  return { from, to };
}

/** Days, newest first, paged by date (a cursor is the next page's last day). */
export function pageDays(args: Record<string, unknown>, tz: string, tag: string, limit: number) {
  const days = daysOf(args, tz);
  const to = decodeCursor<string>(tag, args.cursor) ?? days.to;
  if (!DAY.test(to)) throw new ToolInputError("cursor isn't one this tool gave");
  const from = Date.parse(days.from) > Date.parse(addDays(to, -(limit - 1))) ? days.from : addDays(to, -(limit - 1));
  const next = from > days.from ? encodeCursor(tag, addDays(from, -1)) : undefined;
  return { days: { from, to }, next };
}

export const newestFirst = <T extends { date?: unknown }>(items: T[]) => items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
