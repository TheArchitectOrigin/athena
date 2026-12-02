// What the places route says about the owner's visits (GET /api/places/status), and a day's Places lines as the day
// note shows them: for the Places page (place-visits.ts) and the Timeline import (sources/google-timeline/sheet.ts).
import { h } from "../lib/dom";
import { localToday } from "../lib/time";
import { addDays } from "../../../lib/dates";
import { locale as ownerLocale } from "../../../lib/region";

export interface PlacesStatus {
  days: number;
  first: string | null;
  last: string | null;
  waiting: number;
  places: number;
  life_log: string | null;
  life_log_source: string;
  swarm: boolean;
  tz: string;
  latest: { date: string; lines: string[] } | null;
}

/** "Tuesday 3 November" and its Places lines, as the day note shows them. */
export function dayPreview(latest: { date: string; lines: string[] }): HTMLElement {
  const long = new Date(`${latest.date}T12:00:00Z`).toLocaleDateString(ownerLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const day = latest.date === addDays(localToday(), -1) ? `Yesterday · ${long}` : long;
  return h(
    "div",
    { class: "tlimp-example tlimp-example--day" },
    h("span", { class: "tlimp-example__label" }, day),
    h("span", { class: "tlimp-example__line" }, latest.lines[0]),
    latest.lines[1] ? h("span", { class: "tlimp-example__weather" }, latest.lines[1]) : null
  );
}
