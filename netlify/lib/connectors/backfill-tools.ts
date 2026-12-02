/**
 * History on connect for the accounts whose read tools already page back
 * through everything (backfill.ts), each source's in its own
 * sources/<id>/backfill.ts. The stream calls the account's own
 * tool with no date window, follows its next_cursor or next_page_token, and
 * maps the JSON it gives to Day entries and Watch & read, the way the Life
 * log recipe describes them (recipes.ts). Same requests, same read-only
 * allowlist, as a collection run; no model.
 */
import type { Connector, ConnectorSecrets } from "../../../lib/connectors";
import type { EntryInput } from "../../../lib/days";
import { addPlay, emptyHours, hourOf } from "../../../lib/day-hours";
import { albumDayId } from "../../../lib/day-imports";
import type { BackfillPage, BackfillStream, HistoryBackfill } from "./backfill";
import type { DirectAccount } from "./direct";

type Row = Record<string, unknown>;
export type Mapped = Pick<BackfillPage, "entries" | "watchRead">;

export interface ToolSpec {
  /** The account's tool, and what to pass besides the cursor. */
  tool: string;
  args?: Record<string, unknown>;
  /** Where the rows are in its answer ("items", "films"). */
  list: string;
  map(rows: Row[], tz: string): Mapped;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** One tool as a stream. The cursor is the tool's own next_cursor or next_page_token. */
export function toolStream(account: Pick<DirectAccount, "call">, spec: ToolSpec, tz: string): BackfillStream {
  return {
    id: spec.tool,
    tools: [spec.tool],
    async page(cursor) {
      const args = { ...spec.args, ...(cursor ? (cursor.startsWith("p:") ? { page_token: cursor.slice(2) } : { cursor: cursor.slice(2) }) : {}) };
      const r = await account.call(spec.tool, args);
      // A refusal for this request (busy, a bad cursor): the engine waits and tries again, then gives up.
      if (r.isError) throw new Error(r.text.slice(0, 300));
      const body = JSON.parse(r.text) as Row;
      const rows = Array.isArray(body[spec.list]) ? (body[spec.list] as Row[]) : [];
      const next = str(body.next_cursor) ? `c:${body.next_cursor}` : str(body.next_page_token) ? `p:${body.next_page_token}` : undefined;
      return { ...spec.map(rows, tz), read: rows.length, next };
    },
  };
}

/** A backfill over the adapter's own tools, opened the way a run opens the account. */
export function toolBackfill(specs: ToolSpec[]): HistoryBackfill {
  return {
    tools: specs.map((s) => s.tool),
    async open(connector: Connector, secrets: ConnectorSecrets, ctx) {
      // Loaded here: direct.ts registers the adapters that use this file.
      const { directFor } = await import("./direct");
      const account = await directFor(connector)!.open(connector, secrets);
      return specs.map((s) => toolStream(account, s, ctx.tz));
    },
  };
}

// ---------- Music ----------

/** Plays run to hundreds of thousands: the most recent 100,000. */
export const LISTENS_CAP = 100_000;

interface Session {
  date: string;
  key: string;
  title: string;
  artist?: string;
  count: number;
  /** Plays per local hour (lib/day-hours.ts), from each scrobble's time. */
  hours?: number[];
}

/** The cursor with the oldest day of the last page held back, so a day split over two pages is one entry per album. */
interface ListensCursor {
  c: string;
  held: Session[];
}

/** A music service's plays tool: its name, the Day entries' source, the service's name for errors, and a page's size. */
export interface ListensSpec {
  tool: string;
  source: string;
  label: string;
  limit: number;
}

/**
 * Plays (scrobbles, listens) folded as the Life log folds them: one listened
 * entry per album (or the artist, without one) per day, with count. A page
 * ends part-way through a day, so that day's sessions wait for the next page.
 */
export function listensStream(account: Pick<DirectAccount, "call">, opts: ListensSpec): BackfillStream {
  const label = opts.label;
  return {
    id: opts.tool,
    tools: [opts.tool],
    cap: LISTENS_CAP,
    async page(cursor) {
      let held: Session[] = [];
      let c: string | undefined;
      if (cursor) {
        try {
          ({ c, held } = JSON.parse(cursor) as ListensCursor);
        } catch {
          throw new Error(`Athena lost its place in your ${label} history. Load it again.`);
        }
      }
      const r = await account.call(opts.tool, { limit: opts.limit, ...(c ? { cursor: c } : {}) });
      if (r.isError) throw new Error(r.text.slice(0, 300));
      const body = JSON.parse(r.text) as { items?: Row[]; next_cursor?: string };
      const rows = body.items ?? [];
      const sessions = new Map<string, Session>(held.map((s) => [`${s.date}\u0000${s.key}`, s]));
      for (const t of rows) {
        const date = str(t.date);
        const one = listenSession(t);
        if (!date || !one) continue;
        const { title, artist } = one;
        // The same id as every album-and-day writer (albumDayId), so loads, imports and the hourly check meet.
        const key = albumDayId(date, title, artist).slice(date.length + 1);
        const k = `${date}\u0000${key}`;
        const s = sessions.get(k) ?? { date, key, title, ...(artist ? { artist } : {}), count: 0 };
        s.count++;
        // Each play's local hour, so Music can say when the owner listens. A session held over from an older cursor may have none yet.
        const hour = hourOf(t.time);
        if (hour !== undefined) s.hours = addPlay(s.hours ?? emptyHours(), hour);
        sessions.set(k, s);
      }
      const all = [...sessions.values()];
      const next = str(body.next_cursor);
      const oldest = all.reduce<string | undefined>((o, s) => (!o || s.date < o ? s.date : o), undefined);
      const keep = next ? all.filter((s) => s.date === oldest) : [];
      const out = next ? all.filter((s) => s.date !== oldest) : all;
      return {
        entries: out.map((s) => ({ date: s.date, entry: listenedEntry(opts.source, s.date, s, s.count, s.hours) })),
        read: rows.length,
        next: next ? JSON.stringify({ c: next, held: keep } satisfies ListensCursor) : undefined,
      };
    },
  };
}

/** What a play is folded under: the album, or the artist without one (the Life log's fold, recipes.ts). Also the hourly check's (media-sync.ts). */
export function listenSession(row: Row): { title: string; artist?: string } | null {
  const artist = str(row.artist);
  const title = str(row.album) ?? artist;
  if (!title) return null;
  return { title, ...(artist ? { artist } : {}) };
}

/** A music service's history: its plays, folded (listensStream). */
export function listensBackfill(spec: ListensSpec): HistoryBackfill {
  return {
    tools: [spec.tool],
    async open(connector, secrets) {
      const { directFor } = await import("./direct");
      return [listensStream(await directFor(connector)!.open(connector, secrets), spec)];
    },
  };
}

/** A day's listened entry for one session: the same id (albumDayId) and fields from the history load and the hourly check. */
export function listenedEntry(source: string, date: string, s: { title: string; artist?: string }, count: number, hours?: number[]): EntryInput {
  return clean({ kind: "listened", source, external_id: albumDayId(date, s.title, s.artist), title: s.title, subtitle: s.artist, count: count > 1 ? count : undefined, group: s.artist, hours });
}

/** An entry without its empty fields. */
export function clean(e: Partial<EntryInput> & Pick<EntryInput, "kind" | "source" | "external_id" | "title">): EntryInput {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) if (v !== undefined && v !== "") out[k] = v;
  return out as unknown as EntryInput;
}
