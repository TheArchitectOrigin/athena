import { locale as ownerLocale } from "./region";

/** "Friday 6 November" this year, "Friday 6 November 2023" before it. */
export function dayTitle(day: string, today: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const weekday = date.toLocaleDateString(ownerLocale(), { weekday: "long", timeZone: "UTC" });
  const month = date.toLocaleDateString(ownerLocale(), { month: "long", timeZone: "UTC" });
  return `${weekday} ${d} ${month}${today.slice(0, 4) === day.slice(0, 4) ? "" : ` ${y}`}`;
}
