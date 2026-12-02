// Eventbrite's hourly check: the history load's ids (./backfill.ts; netlify/lib/connectors/activity-recent.ts).
import { zonedToday } from "../../lib/dates";
import { activity, allRows, isoOf, stream } from "../../netlify/lib/connectors/activity-recent";
import { eventbriteRows } from "./backfill";

/** An event ends after it starts: two more days back, so a long one that was on at the last check is still read once it's past. */
const EVENT_SLACK_MS = 2 * 86_400_000;

export const eventbriteRecent = activity({
  source: "eventbrite",
  tools: ["list_orders"],
  words: { other: "event" },
  streams: (account) =>
    [
        stream("orders", ["list_orders"], async (since, ctx) => {
          const { rows } = await allRows(account, "list_orders", { when: "past", after: isoOf(since - EVENT_SLACK_MS) });
          const today = zonedToday(new Date(ctx.now), ctx.tz);
          return { entries: eventbriteRows(rows).entries.filter((e) => e.date <= today), read: rows.length };
        }),
      ],
});
