/** Each proactive rule's name, icon and what it does: Home's cards and Settings → Notifications. */
import type { IconName } from "../components/icons";
import type { CoreRuleId, RuleId } from "../../../lib/proactive/types";
import { CAP_GROUPS, CAP_NOTIFICATIONS, manifestOf, sourceOfRule, sourceRule, sourceSwitches } from "../../../lib/proactive/registry";
import { icons } from "../components/icons";

/** Athena's own rules: each one's name and icon, here and in Settings → Notifications. */
export const RULES: Record<CoreRuleId, { name: string; icon: IconName; meta: string }> = {
  meeting_prep: { name: "Meeting prep", icon: "people", meta: "15 minutes before a meeting with people: what you agreed last time, recent email and open to-dos. It takes the place of the 30-minute alert." },
  after_meeting: { name: "After a meeting", icon: "chat", meta: "Asks how it went. Your answer becomes to-dos, a note or a draft you check before anything is sent." },
  awaiting_reply: { name: "Awaiting reply", icon: "mail", meta: "When an email you sent with a question has had no answer for a few working days." },
  leave_by: { name: "Leave by", icon: "pin", meta: "When to set off for your next event at a place: TfL or Google Maps journey times once you add one in Sources, otherwise an estimate from the distance. A drive is only timed with Google Maps." },
  day_plan: { name: "Lighter day after a short night", icon: "bed", meta: "In the morning, a plan that moves heavy work later, with a one-tap move and Undo." },
  weekly_plan: { name: "Plan for the week", icon: "week", meta: "Sunday evening: next week's to-dos placed on your lighter days. Apply the parts you want." },
  drift: { name: "Drift", icon: "loop", meta: "When a habit slips on the same day three weeks running." },
  routine: { name: "Your routines", icon: "refresh", meta: "Each time one of your Ask routines runs. Set them up in Settings → Ask." },
  team: { name: "Your team", icon: "people", meta: "When one of your Team assistants runs: what it did, and anything waiting for your approval." },
  flow: { name: "Flows", icon: "loop", meta: "When one of your flows tells you something, waits for your approval or an answer, or doesn't finish. A flow you've handed to an assistant follows Your team." },
  due_soon: { name: "Renewals you added", icon: "shield", meta: "Before each date in Life admin, on the days you picked for it. Each item has its own switch too." },
  watch_tonight: { name: "Something to watch tonight", icon: "tv", meta: "On an evening your calendar leaves clear after 19:00: up to three picks from your own watchlist, and why each fits your taste." },
};

const iconOf = (name: string | undefined, fallback: IconName): IconName => (name && name in icons ? (name as IconName) : fallback);

/**
 * Any notification's name and icon, for a card's eyebrow and "Fewer like this": Athena's own rules from RULES, a
 * capability's from lib/proactive/registry.ts, a source's from its manifest ("DVLA", with its icon).
 * `what` names the kind in "No … for 30 days".
 */
export function ruleInfo(id: RuleId): { name: string; icon: IconName; what: string } {
  if (id in RULES) {
    const r = RULES[id as CoreRuleId];
    return { name: r.name, icon: r.icon, what: `${r.name.toLowerCase()} nudges` };
  }
  const cap = CAP_NOTIFICATIONS.find((c) => c.id === id);
  if (cap) return { name: CAP_GROUPS[cap.capability]?.name ?? cap.name, icon: iconOf(CAP_GROUPS[cap.capability]?.icon, "bell"), what: `“${cap.name}” notifications` };
  const key = sourceOfRule(id);
  const m = key ? manifestOf(key) : undefined;
  if (m) {
    const s = id === sourceRule(key!) ? null : sourceSwitches(m).find((x) => x.id === id);
    const lower = (x: string) => (/^[A-Z][a-z]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
    return { name: m.label, icon: iconOf(m.icon, "plug"), what: s ? `reminders about ${lower(s.name)}` : `${m.label} notifications` };
  }
  return { name: "From your team", icon: "team", what: "these" };
}
