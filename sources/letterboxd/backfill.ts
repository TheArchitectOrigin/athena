// History on connect: the diary (netlify/lib/connectors/backfill-tools.ts).
import type { BackfillPage } from "../../netlify/lib/connectors/backfill";
import { toolBackfill, type Mapped } from "../../netlify/lib/connectors/backfill-tools";
import { clean, num, str, type Row } from "../../netlify/lib/connectors/activity-recent";
import { titleKey, type WatchReadInput } from "../../lib/watch-read-sync";

/** A diary entry: a watched entry with its rating, and the film, watched, for Watch & read. */
export function letterboxdRows(rows: Row[]): Mapped {
  const entries: BackfillPage["entries"] = [];
  const watchRead: WatchReadInput[] = [];
  for (const r of rows) {
    const date = str(r.watched_on);
    const title = str(r.title);
    if (!date || !title) continue;
    const id = str(r.link) ?? `${titleKey("film", title)}:${r.year ?? ""}`;
    const note = [r.rewatch ? "rewatch" : undefined, str(r.review)?.slice(0, 200)].filter(Boolean).join(" · ") || undefined;
    entries.push({ date, entry: clean({ kind: "watched", source: "letterboxd", external_id: `${date}:${id}`, title, subtitle: num(r.year) ? String(r.year) : undefined, url: str(r.link), note }) });
    watchRead.push({ kind: "film", title, year: num(r.year), status: "done", ...(str(r.rating) ? { rating: str(r.rating) } : {}), at: date, url: str(r.link), source: "letterboxd" });
  }
  return { entries, watchRead };
}

export const letterboxdBackfill = toolBackfill([{ tool: "list_diary", args: { limit: 50 }, list: "films", map: letterboxdRows }]);
