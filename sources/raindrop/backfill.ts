// History on connect: bookmarks, `raindrop:<id>` (netlify/lib/connectors/backfill-tools.ts).
import { toolBackfill, type Mapped } from "../../netlify/lib/connectors/backfill-tools";
import { clean, str, type Row } from "../../netlify/lib/connectors/activity-recent";

/** A Raindrop.io bookmark: a saved entry on the day it was saved, the collection as its note. */
export function raindropRows(rows: Row[]): Mapped {
  return {
    entries: rows.flatMap((r) => {
      const date = str(r.saved_on);
      const id = str(r.id);
      const title = str(r.title);
      if (!date || !id || !title) return [];
      return [{ date, entry: clean({ kind: "saved", source: "raindrop", external_id: `raindrop:${id}`, title, subtitle: str(r.site), url: str(r.link), note: str(r.collection) }) }];
    }),
  };
}

export const raindropBackfill = toolBackfill([{ tool: "list_bookmarks", args: { limit: 50 }, list: "items", map: raindropRows }]);
