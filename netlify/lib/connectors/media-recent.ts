/**
 * The toolkit for the hourly check's plays and watches streams (media-sync.ts), each source's in its own
 * sources/<id>/recent.ts, built from the history load's own readers and mappers (backfill-tools.ts,
 * sources/<id>/backfill.ts) so the ids match. Each reads from a point in time, newest first: a dated tool is asked
 * with `after`; a listing with no time filter is paged until a page reaches back past it (untilSeen), or read whole
 * (fullRead). GETs only, the same requests a Life log run makes.
 */
import type { Connector, ConnectorSecrets } from "../../../lib/connectors";
import { zonedParts, zonedToInstant } from "../../../lib/dates";
import type { BackfillStream } from "./backfill";
import { listenedEntry, listenSession } from "./backfill-tools";
import type { DirectAccount } from "./direct";
import type { RecentRead, RecentStream, RecentSync } from "./media-sync";

/** Pages a stream reads at most in one check. */
export const MAX_PAGES = 10;

/** A play's local day and hour. */
export function playSlot(ms: number, tz: string): { date: string; hour: number } {
  const p = zonedParts(new Date(ms), tz);
  return { date: p.date, hour: p.hour };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const isoOf = (ms: number) => new Date(ms).toISOString();

/** A row's time: played_at or at (UTC), else its day. */
function rowTime(r: Row, tz: string): number | undefined {
  const t = Date.parse(str(r.played_at) ?? str(r.at) ?? "");
  if (Number.isFinite(t)) return t;
  const day = str(r.date) ?? str(r.watched_on) ?? str(r.saved_date);
  return day ? zonedToInstant(day, str(r.time) ?? "00:00", tz).getTime() : undefined;
}

/** Pages of an account's tool from `since` (its `after`), newest first, until it says there's nothing more. */
async function* toolPages(account: Pick<DirectAccount, "call">, tool: string, args: Record<string, unknown>, list: string, since: number): AsyncGenerator<Row[]> {
  let cursor: Record<string, string> = {};
  for (let n = 0; n < MAX_PAGES; n++) {
    const r = await account.call(tool, { ...args, after: isoOf(since), ...cursor });
    if (r.isError) throw new Error(r.text.slice(0, 300));
    const body = JSON.parse(r.text) as Row;
    yield Array.isArray(body[list]) ? (body[list] as Row[]) : [];
    if (str(body.next_cursor)) cursor = { cursor: str(body.next_cursor)! };
    else if (str(body.next_page_token)) cursor = { page_token: str(body.next_page_token)! };
    else return;
  }
}

/** A dated tool mapped by the history load's own mapper. */
export function recentToolStream(account: Pick<DirectAccount, "call">, spec: { tool: string; args?: Record<string, unknown>; list: string; map(rows: Row[], tz: string): Pick<RecentRead, "entries" | "watchRead"> }, tz: string): RecentStream {
  return {
    id: spec.tool,
    tools: [spec.tool],
    async read(since) {
      const out: RecentRead = { entries: [], watchRead: [], read: 0 };
      for await (const rows of toolPages(account, spec.tool, spec.args ?? {}, spec.list, since)) {
        const m = spec.map(rows, tz);
        out.entries.push(...m.entries);
        out.watchRead!.push(...(m.watchRead ?? []));
        out.read += rows.length;
        for (const r of rows) {
          const t = rowTime(r, tz);
          if (t !== undefined && t <= Date.now() + 60_000) out.newest = Math.max(out.newest ?? 0, t);
        }
      }
      return out;
    },
  };
}

/** Plays, each with its time, folded by album or artist as the history load folds them. */
export function recentPlaysStream(account: Pick<DirectAccount, "call">, opts: { tool: string; source: string; limit: number; rereads?: boolean }, tz: string): RecentStream {
  return {
    id: "plays",
    tools: [opts.tool],
    music: opts.source,
    ...(opts.rereads ? { rereads: true } : {}),
    async read(since) {
      const out: RecentRead = { entries: [], plays: [], read: 0 };
      for await (const rows of toolPages(account, opts.tool, { limit: opts.limit }, "items", since)) {
        out.read += rows.length;
        for (const r of rows) {
          const at = rowTime(r, tz);
          const s = listenSession(r);
          if (at === undefined || !s || at < since) continue;
          const { date } = playSlot(at, tz);
          out.plays!.push({ at, date, entry: listenedEntry(opts.source, date, s, 1) });
          out.newest = Math.max(out.newest ?? 0, at);
        }
      }
      return out;
    },
  };
}

/** A history load stream with no time filter: pages from the newest until one reaches back past `since`. */
export function untilSeen(stream: BackfillStream): RecentStream {
  return {
    id: stream.id,
    tools: stream.tools,
    async read(since) {
      const out: RecentRead = { entries: [], watchRead: [], read: 0 };
      let cursor: string | undefined;
      for (let n = 0; n < MAX_PAGES; n++) {
        const page = await stream.page(cursor);
        out.read += page.read;
        const times = [...page.entries.map((e) => Date.parse(e.entry.at ?? "")), ...(page.watchRead ?? []).map((w) => Date.parse(w.at ?? ""))].filter((t) => Number.isFinite(t));
        // Only what's newer than the start: older rows are the history load's.
        const keep = (at: string | undefined) => !at || !Number.isFinite(Date.parse(at)) || Date.parse(at) >= since;
        out.entries.push(...page.entries.filter((e) => keep(e.entry.at)));
        out.watchRead!.push(...(page.watchRead ?? []).filter((w) => keep(w.at)));
        if (times.length) out.newest = Math.max(out.newest ?? 0, ...times);
        if (!page.next || !page.read || (times.length && Math.min(...times) < since)) break;
        cursor = page.next;
      }
      return out;
    },
  };
}

/**
 * A history load stream with no useful order to stop on (a watchlist, playlists by position, subscriptions
 * alphabetically): read whole, keeping only what's dated since then. At most every `everyMs`, so a large
 * library doesn't cost a full read each hour; until then the cursor stays put and the next read covers the gap.
 */
export function fullRead(stream: BackfillStream, opts: { everyMs?: number; maxPages?: number } = {}): RecentStream {
  return {
    id: stream.id,
    tools: stream.tools,
    async read(since, ctx) {
      const now = ctx?.now ?? Date.now();
      const st = ctx?.state;
      if (opts.everyMs && st && typeof st.full === "number" && now - st.full < opts.everyMs) return { entries: [], read: 0 };
      const out: RecentRead = { entries: [], watchRead: [], read: 0 };
      const keep = (at: string | undefined) => !at || !Number.isFinite(Date.parse(at)) || Date.parse(at) >= since;
      let cursor: string | undefined;
      for (let n = 0; n < (opts.maxPages ?? MAX_PAGES * 2); n++) {
        const page = await stream.page(cursor);
        out.read += page.read;
        out.entries.push(...page.entries.filter((e) => keep(e.entry.at)));
        out.watchRead!.push(...(page.watchRead ?? []).filter((w) => keep(w.at)));
        if (!page.next || !page.read) break;
        cursor = page.next;
      }
      if (st) st.full = now;
      return { ...out, newest: now };
    },
  };
}

/** An account opened the way a run opens it, for its own tools. */
export async function opened(connector: Connector, secrets: ConnectorSecrets): Promise<DirectAccount> {
  // Loaded here: direct.ts registers the adapters that use this file.
  const { directFor } = await import("./direct");
  return directFor(connector)!.open(connector, secrets);
}

/** A music service that keeps every play and takes late ones: each check reads again from yesterday. */
export const playsRecent = (source: string, tool: string, limit: number): RecentSync => ({
  source,
  tools: [tool],
  async open(connector, secrets, ctx) {
    return [recentPlaysStream(await opened(connector, secrets), { tool, source, limit, rereads: true }, ctx.tz)];
  },
});

/** One dated tool, mapped by the history load's mapper. */
export const datedRecent = (source: string, tool: string, list: string, limit: number, map: (rows: Row[], tz: string) => Pick<RecentRead, "entries" | "watchRead">): RecentSync => ({
  source,
  tools: [tool],
  async open(connector, secrets, ctx) {
    return [recentToolStream(await opened(connector, secrets), { tool, args: { limit }, list, map }, ctx.tz)];
  },
});

/** How often a whole read (fullRead) runs, for listings that change slowly. */
export const SIX_HOURS = 6 * 3600_000;
