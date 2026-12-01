/**
 * Due soon: one rule for every dated renewal in Life admin (a passport, an insurance policy, a car's MOT).
 *
 * It speaks in windows taken from the item's own remind days. With [30, 7, 0], a date 30 to 8 days away is in the
 * 30-day window, 7 to 1 days away in the 7-day window, and the day itself in the 0 window. Each window is one key,
 * `due:<asset>:<renews_on>:<window>`, so it's said once; a nudge held for quiet hours or the cap comes back on the next
 * run inside the same window, because rules are worked out again each time. A new date is a new key, and the old
 * cards are closed where the date is written (lib/memory.ts, lib/car-sync.ts).
 *
 * An item a source wrote follows that source's switch (`source:dvla:dues`) and uses its words (the manifest's
 * `dues`); one added by hand follows the core "Renewals you added" switch (`due_soon`). An item whose own switch is
 * off is never spoken for. The morning briefing still lists it on its remind days (lib/briefing.ts).
 */
import { addDays, daysBetween, zonedToInstant } from "../dates";
import { dueKeyPrefix } from "./due-keys";
import { duesRule, manifestOf } from "./registry";
import type { DueInput, Nudge, ProactiveInput } from "./types";
import { dayMonth } from "./words";

/** The window a date is in today: the smallest remind day at or above the days left. Null outside every window. */
export function dueWindow(today: string, due: string, remind: number[]): number | null {
  const n = daysBetween(today, due);
  if (n < 0) return null;
  const at = remind.filter((d) => Number.isInteger(d) && d >= n);
  return at.length ? Math.min(...at) : null;
}

/** When a window's card leaves Home: when the next window opens, or the day after the date. */
export function dueWindowEnds(due: string, window: number, remind: number[]): string {
  const next = remind.filter((d) => d < window);
  return next.length ? addDays(due, -Math.max(...next)) : addDays(due, 1);
}

export const dueKey = (d: Pick<DueInput, "asset_id" | "renews_on">, window: number) => `${dueKeyPrefix(d.asset_id)}${d.renews_on}:${window}`;

const fill = (template: string, label: string) => template.replace(/\{label\}/g, label);

export function dueSoon(input: ProactiveInput): Nudge[] {
  const out: Nudge[] = [];
  for (const d of input.dues ?? []) {
    const remind = d.remind.length ? d.remind : [0];
    const window = dueWindow(input.today, d.renews_on, remind);
    if (window === null) continue;
    const n = daysBetween(input.today, d.renews_on);
    const when = n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
    const on = n === 0 ? "today" : n === 1 ? "tomorrow" : `on ${dayMonth(d.renews_on)}`;
    const m = d.source ? manifestOf(d.source) : undefined;
    const kind = d.due_kind ? m?.dues?.[d.due_kind] : undefined;
    // A source's words when it says what this is ("MOT" for the Ford Focus); otherwise the item's own name.
    const what = kind && d.label ? kind.label : d.name;
    const about = kind && d.label ? d.label : null;
    const others = remind.filter((x) => x !== window).sort((a, b) => b - a);
    out.push({
      rule: d.source ? duesRule(d.source) : "due_soon",
      key: dueKey(d, window),
      title: `${what} is due ${when}`,
      body: about ? `${about}: ${what} is due ${on}.` : `It's due ${on}.`,
      why: [
        about ? `Life admin has the ${what} for the ${about} due on ${dayMonth(d.renews_on)}.` : `Life admin has “${d.name}” due on ${dayMonth(d.renews_on)}.`,
        ...(m ? [`${m.label} keeps the date up to date. When it's renewed, the new date shows up and this goes quiet.`] : []),
        others.length ? `You'll hear about it again ${others.map((x) => (x === 0 ? "on the day" : x === 1 ? "the day before" : `${x} days before`)).join(" and ")}.` : "This is the last reminder about it.",
      ],
      context: about ? `${about}: ${what} due ${dayMonth(d.renews_on)}.` : `${d.name}: due ${dayMonth(d.renews_on)}.`,
      prompt: kind?.prompt && about ? fill(kind.prompt, about) : `Help me renew ${d.name}`,
      about: [],
      actions: [],
      expires_at: zonedToInstant(dueWindowEnds(d.renews_on, window, remind), "00:00", input.tz).toISOString(),
    });
  }
  return out;
}
