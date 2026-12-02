// Shared by Plex and Jellyfin (sources/plex/, sources/jellyfin/): a media server's plays as Day entries and Watch & read.
import type { BackfillPage } from "../../../netlify/lib/connectors/backfill";
import type { Mapped } from "../../../netlify/lib/connectors/backfill-tools";
import { clean, num, str, type Row } from "../../../netlify/lib/connectors/activity-recent";
import type { WatchReadInput } from "../../../lib/watch-read-sync";

/** A media server's play (any server whose watch_history has these fields): a watched entry, and the film or show for Watch & read (recipes.ts). */
export function mediaServerRows(source: string) {
  return (rows: Row[]): Mapped => {
    const entries: BackfillPage["entries"] = [];
    const items = new Map<string, WatchReadInput>();
    for (const r of rows) {
      const date = str(r.date);
      if (!date) continue;
      if (r.kind === "film" && str(r.title) && str(r.id)) {
        entries.push({ date, entry: clean({ kind: "watched", source, external_id: `${date}:${r.id}`, title: str(r.title)!, subtitle: num(r.year) ? String(r.year) : undefined, url: str(r.link) }) });
        const k = `film:${r.id}`;
        if (!items.has(k)) items.set(k, { kind: "film", title: str(r.title)!, year: num(r.year), status: "done", at: date, url: str(r.link), external_id: String(r.id), source });
      } else if (r.kind === "episode" && str(r.show)) {
        const se = num(r.season) !== undefined && num(r.episode) !== undefined ? `S${r.season}E${r.episode}` : "";
        const subtitle = [se, str(r.title)].filter(Boolean).join(" · ") || undefined;
        entries.push({ date, entry: clean({ kind: "watched", source, external_id: `${date}:${str(r.link) ?? `${r.show}:${se}`}`, title: str(r.show)!, subtitle, url: str(r.link), group: str(r.show) }) });
        const k = `show:${r.show_id ?? r.show}`;
        if (!items.has(k)) items.set(k, { kind: "tv", title: str(r.show)!, status: "reading", at: date, url: str(r.show_link), ...(str(r.show_id) ? { external_id: String(r.show_id) } : {}), source });
      }
    }
    return { entries, watchRead: [...items.values()] };
  };
}
