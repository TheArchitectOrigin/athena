/**
 * Your activity, beyond plays and watches: the toolkit for the hourly check's
 * streams of every other Life log source with a direct adapter (each source's
 * own sources/<id>/recent.ts). Each stream calls the account's own read tools
 * (the same GETs a Life log run makes, under the same "What Athena can read"
 * allowlist) and maps the rows the way the Life log recipe says (recipes.ts),
 * so the evening run only writes the day's line. No model.
 *
 * Here, for any source:
 *  - activity() and stream(): a source's reads over its open account.
 *  - habitsRecent(): the habits contract's `<day>:<habit or task id>` per day
 *    (lib/capabilities/habits.ts). A day written before as `<id>:<day>` keeps
 *    that id (media-sync.ts keepOldHabitIds).
 *  - postsRecent(): the owner's posts, one entry each by link; a busy day's
 *    count `posts:<day>`. @handles are taken out, a reply is "Replied: …"
 *    with no name.
 *  - healthRecent(): no entries. Each health account's day() (its source's
 *    HealthImplementation, lib/capabilities/health.ts) goes to the sealed
 *    health days (lib/health.ts): the last 3 days every check, and the days
 *    the source says changed late.
 *
 * Other people's names and words never reach an entry.
 */
import { createHash } from "node:crypto";
import type { Connector, ConnectorSecrets } from "../../../lib/connectors";
import { addDays, zonedToday } from "../../../lib/dates";
import type { EntryInput } from "../../../lib/days";
import { checkHealthDay, LATE_DAYS_BACK, type HealthDay, type HealthImplementation, type HealthSource } from "../../../lib/capabilities/health";
import type { DirectAccount } from "./direct";
import type { RecentRead, RecentStream, RecentSync, StreamContext, Tally } from "./media-sync";

export type Row = Record<string, unknown>;
export type Dated = { date: string; entry: EntryInput };

export const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
export const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
export const isoOf = (ms: number) => new Date(ms).toISOString();
export const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 16);

/** Days a per-day stream reads at most in one check. */
export const MAX_DAYS = 8;
/** Pages of one listing at most in one check. */
export const MAX_PAGES = 10;
/** Health: days re-read every check, for a watch that synced late. */
export const HEALTH_DAYS = 3;
/** Posts: more posts than this in a day is one count entry and the 3 most liked. */
export const BUSY_DAY = 10;
/** Undated saves: items remembered (as hashes) so one isn't new again. */
export const KEEP_SEEN = 300;

/** An entry without its empty fields. */
export function clean(e: Partial<EntryInput> & Pick<EntryInput, "kind" | "source" | "external_id" | "title">): EntryInput {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) if (v !== undefined && v !== "") out[k] = v;
  return out as unknown as EntryInput;
}

/** Every row of a listing, following next_cursor or next_page_token. */
export async function allRows(account: Pick<DirectAccount, "call">, tool: string, args: Record<string, unknown>, list = "items"): Promise<{ rows: Row[]; body: Row }> {
  const rows: Row[] = [];
  let cursor: Record<string, string> = {};
  let first: Row = {};
  for (let n = 0; n < MAX_PAGES; n++) {
    const r = await account.call(tool, { ...args, ...cursor });
    if (r.isError) throw new Error(r.text.slice(0, 300));
    const body = JSON.parse(r.text) as Row;
    if (n === 0) first = body;
    if (Array.isArray(body[list])) rows.push(...(body[list] as Row[]));
    if (str(body.next_cursor)) cursor = { cursor: str(body.next_cursor)! };
    else if (str(body.next_page_token)) cursor = { page_token: str(body.next_page_token)! };
    else break;
  }
  return { rows, body: first };
}

/** The local days from `since` to today, oldest first, at most MAX_DAYS. */
export function daysFrom(since: number, ctx: Pick<StreamContext, "tz" | "now">): string[] {
  const today = zonedToday(new Date(ctx.now), ctx.tz);
  let d = zonedToday(new Date(since), ctx.tz);
  if (d < addDays(today, -(MAX_DAYS - 1))) d = addDays(today, -(MAX_DAYS - 1));
  const out: string[] = [];
  for (; d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}

/** An account opened the way a run opens it, for its own tools. */
async function opened(connector: Connector, secrets: ConnectorSecrets): Promise<DirectAccount> {
  const { directFor } = await import("./direct");
  return directFor(connector)!.open(connector, secrets);
}

/** A source's reads: its streams over an open account, and `open`, which opens it the way a run does. */
export type ActivityDef = Omit<RecentSync, "open"> & { streams(account: Pick<DirectAccount, "call">): RecentStream[] };
export function activity(def: ActivityDef): RecentSync & ActivityDef {
  return { ...def, open: async (connector, secrets) => def.streams(await opened(connector, secrets)) };
}

/** A stream with one read: everything since then. Newest seen is the check's own start (the tools are asked up to now). */
export function stream(id: string, tools: string[], read: (since: number, ctx: StreamContext) => Promise<Omit<RecentRead, "read" | "newest"> & { read?: number }>): RecentStream {
  return {
    id,
    tools,
    async read(since, ctx) {
      const started = ctx!.now;
      const r = await read(since, ctx!);
      return { read: r.entries.length, ...r, newest: started };
    },
  };
}

// ---------- Habits ----------

/** A habits source's days: `tool` asked for each day since then, mapped by the source's own `map`. */
export const habitsRecent = (source: string, tool: string, map: (date: string, rows: Row[]) => Dated[], withhold: string[]) =>
  activity({
  source,
  tools: [tool],
  withhold,
  streams: (account) =>
    [
        stream("habits", [tool], async (since, ctx) => {
          const entries: Dated[] = [];
          let read = 0;
          for (const date of daysFrom(since, ctx)) {
            const { rows } = await allRows(account, tool, { date });
            read += rows.length;
            entries.push(...map(date, rows));
          }
          return { entries, read };
        }),
      ],
});

// ---------- Posts ----------

/** The owner's first words, about 80 characters: no @handles, no links. */
export function firstWords(text: string | undefined, max = 80): string {
  const t = (text ?? "")
    .replace(/(^|[\s(])@[\w.-]+(?:@[\w.-]+)?/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

/** One post's title: the warning alone, "Replied: …", "Quoted a post", or the first words. */
export function postTitle(p: Row): string {
  const cw = str(p.content_warning);
  if (cw) return cw;
  const words = firstWords(str(p.text));
  if (p.kind === "reply") return words ? `Replied: ${words}` : "Replied";
  if (p.quote === true) return "Quoted a post";
  return words || "Posted";
}

const likesOf = (p: Row) => num(p.likes) ?? num(p.favourites) ?? 0;

/**
 * A day's posts: one posted entry each, or on a busy day (more than 10)
 * one entry with the count plus the 3 most liked. `tally` counts each post
 * once, whichever way the day is written.
 */
export function socialDay(source: { id: string; label: string }, date: string, rows: Row[]): { entries: Dated[]; tally: Tally[]; keep?: string[] } {
  const { id, label } = source;
  const posts = rows.filter((p) => str(p.link));
  const tally = posts.map((p) => ({ key: `${id}\u0000${str(p.link)}`, word: "post" as const, n: 1, date }));
  const one = (p: Row, note?: string): Dated => ({ date, entry: clean({ kind: "posted", source: id, external_id: str(p.link)!, title: postTitle(p), url: str(p.link), note }) });
  if (posts.length <= BUSY_DAY) return { entries: posts.map((p) => one(p)), tally };
  const top = [...posts].sort((a, b) => likesOf(b) - likesOf(a)).slice(0, 3);
  const entries = [{ date, entry: { kind: "posted", source: id, external_id: `posts:${date}`, title: `${posts.length} posts on ${label}`, count: posts.length } as EntryInput }, ...top.map((p) => one(p, TOP_NOTE))];
  // The day's single posts written before it got busy go: the count entry stands for them.
  return { entries, tally, keep: entries.map((e) => e.entry.external_id) };
}

/** A busy day's most liked posts: counted in the day's count entry, not again. */
export const TOP_NOTE = "one of the day's most liked";

/** A source's own posts by day (`source` is its manifest: id and label). */
export const postsRecent = (source: { id: string; label: string }) =>
  activity({
  source: source.id,
  tools: ["my_posts"],
  streams: (account) =>
    [
        stream("posts", ["my_posts"], async (since, ctx) => {
          const out: RecentRead = { entries: [], tally: [], drop: [], read: 0 };
          for (const date of daysFrom(since, ctx)) {
            const { rows } = await allRows(account, "my_posts", { date });
            out.read += rows.length;
            const d = socialDay(source, date, rows);
            out.entries.push(...d.entries);
            out.tally!.push(...d.tally);
            if (d.keep) out.drop!.push({ date, source: source.id, kind: "posted", keep: d.keep });
          }
          return out;
        }),
      ],
});

// ---------- Health days ----------

/** A source's answer for a day as a health day, or null when it has no figures (nothing worn, nothing logged) or won't read. */
export const healthDayOf = (raw: unknown, source: HealthSource, today: string): HealthDay | null => checkHealthDay(raw, source, today);

/** What a health day counts as in the run's line: each workout, and a day with other figures. Hashes only. */
export function healthTally(day: HealthDay): Tally[] {
  const { date, source, workouts, ...rest } = day;
  const out: Tally[] = (workouts ?? []).map((w, i) => ({ key: `${source}\u0000${date}\u0000${w.start ?? i}\u0000${w.type}`, word: "workout", n: 1, date }));
  if (Object.keys(rest).length) out.push({ key: `${source}\u0000${date}`, word: "health day", n: 1, date });
  return out;
}

/**
 * The hourly check for a health account: the last HEALTH_DAYS days and any the source says changed late, each
 * through its day() and checkHealthDay, sealed as health days. `source` is the storage key.
 */
export const healthRecent = (source: HealthSource, impl: HealthImplementation) =>
  activity({
  source,
  tools: impl.tools,
  withhold: impl.withhold,
  whole: true,
  health: true,
  streams: (account) =>
    [
        stream("days", impl.tools, async (since, ctx) => {
          const today = zonedToday(new Date(ctx.now), ctx.tz);
          const days = new Set(daysFrom(Math.min(since, ctx.now - (HEALTH_DAYS - 1) * 86_400_000), ctx));
          for (let i = 0; i < HEALTH_DAYS; i++) days.add(addDays(today, -i));
          for (const d of (await impl.lateDays?.(account, { today, allowed: ctx.allowed })) ?? [])
            if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && d >= addDays(today, -LATE_DAYS_BACK)) days.add(d);
          const out: RecentRead = { entries: [], health: [], tally: [], read: 0 };
          for (const date of [...days].sort()) {
            const raw = await impl.day(account, date);
            out.read++;
            const day = healthDayOf(raw, source, today);
            if (!day) continue;
            out.health!.push(day);
            out.tally!.push(...healthTally(day));
          }
          return out;
        }),
      ],
});
