// Trakt's hourly check, and its ratings for the evening run (netlify/lib/connectors/media-recent.ts).
import type { Connector, ConnectorSecrets } from "../../lib/connectors";
import { ServiceError } from "../../netlify/lib/connectors/feeds-shared";
import type { RecentRead, RecentStream, RecentSync } from "../../netlify/lib/connectors/media-sync";
import { fullRead, playSlot, SIX_HOURS, untilSeen } from "../../netlify/lib/connectors/media-recent";
import { historyRow, PAGE_SIZE, traktStreams, type TraktRow } from "./backfill";
import { TRAKT_READ, TraktSession } from "./api";

/** Trakt's playback progress: started and paused, a watched entry with "started, paused at 40%" (the Life log recipe), and a film partway through as reading. */
export function inProgressRows(rows: Array<TraktRow & { progress?: number; paused_at?: string }>, since: number, tz: string): Pick<RecentRead, "entries" | "watchRead"> {
  const out: Pick<RecentRead, "entries" | "watchRead"> = { entries: [], watchRead: [] };
  for (const row of rows) {
    const at = Date.parse(row.paused_at ?? "");
    if (!Number.isFinite(at) || at < since || row.id === undefined) continue;
    const h = historyRow({ ...row, watched_at: row.paused_at }, tz);
    if (!h.entry) continue;
    const note = `started, paused at ${Math.round(row.progress ?? 0)}%`;
    out.entries.push({ date: h.entry.date, entry: { ...h.entry.entry, external_id: `progress:${row.id}`, note } });
    if (h.item) out.watchRead!.push({ ...h.item, status: "reading" });
  }
  return out;
}

/**
 * Trakt: history hourly, the watchlist (added that day: saved), what's partway through (a watched entry
 * "started, paused at 40%"), and ratings into Watch & read every 6 hours. The evening run puts the day's
 * ratings on its watched entries (ratingsSince) and writes only the line.
 */
export const traktRecent: RecentSync = {
  source: "trakt",
  tools: ["list_history", "list_ratings", "list_watchlist", "list_in_progress"],
  ratingsSince: (connector, secrets, since, tz) => traktRatingsSince(connector, secrets, since, tz),
  async open(connector, secrets, ctx) {
    if (!secrets.tokens) throw new ServiceError("trakt", 401, "Not signed in yet", true);
    const session = new TraktSession(connector, secrets);
    const streams = traktStreams(session, ctx.tz);
    const progress: RecentStream = {
      id: "in_progress",
      tools: ["list_in_progress"],
      async read(since) {
        const r = await session.get<Array<TraktRow & { progress?: number; paused_at?: string }>>("/sync/playback", {});
        const rows = Array.isArray(r.items) ? r.items : [];
        return { ...inProgressRows(rows, since, ctx.tz), read: rows.length, newest: Date.now() };
      },
    };
    return [
      untilSeen(streams.find((s) => s.id === "history")!),
      fullRead(streams.find((s) => s.id === "watchlist")!, { maxPages: 5 }),
      progress,
      fullRead(streams.find((s) => s.id === "ratings")!, { everyMs: SIX_HOURS }),
    ];
  },
};

/** Trakt's film and show ratings given since then, with the owner's day: up to five pages, whatever order Trakt sends them in. */
export async function traktRatingsSince(connector: Connector, secrets: ConnectorSecrets, since: number, tz: string, session: Pick<TraktSession, "get"> = new TraktSession(connector, secrets)): Promise<Array<{ date: string; title: string; rating: number }>> {
  if (!secrets.tokens) return [];
  const out: Array<{ date: string; title: string; rating: number }> = [];
  for (let page = 1; page <= 5; page++) {
    const r = await session.get<TraktRow[]>(TRAKT_READ.ratings, { page, limit: PAGE_SIZE });
    for (const row of Array.isArray(r.items) ? r.items : []) {
      const t = Date.parse(row.rated_at ?? "");
      const titled = row.type === "movie" ? row.movie : row.type === "show" ? row.show : undefined;
      if (!titled?.title || !row.rating || !Number.isFinite(t) || t < since) continue;
      out.push({ date: playSlot(t, tz).date, title: titled.title, rating: row.rating });
    }
    if (r.page >= r.pageCount) break;
  }
  return out;
}
