// History on connect: past orders, `eventbrite:<order id>` (netlify/lib/connectors/backfill-tools.ts).
import { toolBackfill, type Mapped } from "../../netlify/lib/connectors/backfill-tools";
import { clean, num, str, type Row } from "../../netlify/lib/connectors/activity-recent";

/** An Eventbrite order: an other entry on the day the event happened (backfill.ts leaves out days still to come). */
export function eventbriteRows(rows: Row[]): Mapped {
  return {
    entries: rows.flatMap((r) => {
      const date = str(r.date);
      const id = str(r.order_id);
      const title = str(r.event);
      if (!date || !id || !title) return [];
      const where = [str(r.venue), str(r.town)].filter(Boolean).join(", ") || undefined;
      return [{ date, entry: clean({ kind: "other", source: "eventbrite", external_id: `eventbrite:${id}`, title, subtitle: [str(r.time), where].filter(Boolean).join(" · ") || undefined, url: str(r.link), minutes: num(r.minutes), group: "Events" }) }];
    }),
  };
}

export const eventbriteBackfill = toolBackfill([{ tool: "list_orders", args: { when: "past" }, list: "items", map: eventbriteRows }]);
