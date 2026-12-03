/**
 * Your work, counted: a collection with no model. Each run calls the work
 * accounts' own read tools with fixed arguments (callTool, never Claude) and
 * stores only the owner's own activity in work_items (lib/work.ts), sealed.
 *
 * Every source that provides `work` (lib/capabilities/work.ts) is read the
 * same way: its sources/<id>/server.ts says which tools it needs, which
 * streams it reads, who the owner is (me) and how to read one page of a
 * stream (read), with its own parser. Linear reads issues assigned to the
 * owner; GitHub reads pull requests the owner opened, reviewed or merged for
 * someone else. This file is the driver and names no source.
 *
 * Nothing about anyone else is stored: each source's parser drops a
 * teammate's issue and a PR's author before saving, and lib/work.ts refuses a
 * record the contract refuses. Ask reads other people's work live from the
 * same accounts and keeps nothing (lib/answer.ts).
 *
 * As Plays and watches does (media-sync.ts):
 *  - State per account in settings (`work_sync.<id>`): for each stream, the
 *    newest change seen, a read left part-way (the cursor to carry on from)
 *    and the source's own memory; a lease and a wait. Times, cursors and
 *    hashes only.
 *  - Each run reads from the start of yesterday or two hours before the
 *    newest change seen, whichever is earlier, so an issue closed late or a
 *    review that arrived after the PR changed is still counted. The first run
 *    reads back a year; what doesn't fit is carried on next run.
 *  - Only the reads the owner allows under "What Athena can read".
 *  - A 429 waits an hour, a 5xx 15 minutes; a reply in a shape Athena
 *    doesn't know fails the account with a plain error and stores nothing.
 *
 * Titles and ids are never logged.
 */
import { getConnector, listCollections, type Collection, type Connector, type RunStatsJson } from "#lib/connectors";
import { getOwnerTimeZone, qRaw } from "#lib/db";
import { addDays, zonedToInstant, zonedToday } from "#lib/dates";
import { readWorkItems, saveWorkItems, workKey, type WorkItem } from "#lib/work";
import type { WorkSource } from "#lib/capabilities/work.server";
import { storageKeyOf } from "#lib/sources/types";
import { SOURCE_SERVERS } from "#sources/server";
import { capabilityOf } from "../sources";
import { callTool, ConnectorNeedsSignIn, openConnector, type OpenConnector } from "./mcp-client";
import { waitAfter } from "./media-sync";
import { ShapeUnknown } from "./work-parse";
import { errorDetail } from "#lib/error-detail";
import { locale as ownerLocale } from "#lib/region";
import { provenanceFromConnector } from "#lib/provenance";

export const RECIPE = "work-sync";
/** Each provider's `work`, from the registry (sources/<id>/server.ts); a test can add its own. */
let extraSources: Record<string, WorkSource> = {};
export function useWorkSources(sources: Record<string, WorkSource> | null): void {
  extraSources = sources ?? {};
}

/** The `work` implementation for a provider, or undefined when it counts none. */
export function workSourceFor(provider: string): WorkSource | undefined {
  return extraSources[provider] ?? capabilityOf(SOURCE_SERVERS.find((s) => s.id === provider), "work");
}

/** How far before the newest change a read starts. */
export const OVERLAP_MS = 2 * 60 * 60_000;
/** The first run reads back this far. */
export const FIRST_DAYS = 365;
/** Pages one stream reads in a run. */
export const MAX_PAGES = 10;
export const PAGE_SIZE = 50;
/** Extra lookups (a review count, who merged it) in one run, across the account's streams. */
export const MAX_LOOKUPS = 60;
/** Each account's share of a run. */
export const PER_ACCOUNT_MS = 2 * 60_000;

/** A read left part-way: where it started and the page to carry on from. */
interface Pending {
  since: string;
  /** The source's cursor for the next page. */
  at: string;
}

export interface StreamState {
  /** The newest change seen (ISO). */
  last?: string;
  pending?: Pending;
  /** The source's memory between runs (WorkReadContext.memo): a hash of an id → a time. */
  not_mine?: Record<string, string>;
}

/** Stored as settings `work_sync.<connector id>`. */
export interface WorkSyncState {
  streams?: Record<string, StreamState>;
  last_at?: string;
  resume_at?: string;
  lease_until?: string;
  error?: string;
}

const KEY = (id: string) => `work_sync.${id}`;

export async function getWorkSync(connectorId: string): Promise<WorkSyncState | null> {
  const [row] = await qRaw<{ value: WorkSyncState }>(`SELECT value FROM settings WHERE key = $1`, [KEY(connectorId)]);
  return row?.value ?? null;
}

async function patchState(connectorId: string, patch: Partial<WorkSyncState>): Promise<void> {
  const clear = Object.entries(patch).filter(([, v]) => v === undefined).map(([k]) => k);
  await qRaw(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = (settings.value || EXCLUDED.value) - $3::text[], updated_at = now()`,
    [KEY(connectorId), JSON.stringify(patch), clear],
  );
}

async function claim(connectorId: string, until: string, nowIso: string): Promise<boolean> {
  await qRaw(`INSERT INTO settings (key, value) VALUES ($1, '{}'::jsonb) ON CONFLICT (key) DO NOTHING`, [KEY(connectorId)]);
  const rows = await qRaw<{ key: string }>(
    `UPDATE settings SET value = jsonb_set(value, '{lease_until}', to_jsonb($2::text)), updated_at = now()
     WHERE key = $1 AND COALESCE(value->>'lease_until', '') < $3 AND COALESCE(value->>'resume_at', '') <= $3
     RETURNING key`,
    [KEY(connectorId), until, nowIso],
  );
  return rows.length > 0;
}

/**
 * What a stream reads this run: first a read left part-way (carried on from
 * its page), then the recent changes, from two hours before the newest one
 * seen or the start of yesterday, whichever is earlier (the late re-read). The
 * first run reads back FIRST_DAYS.
 */
export function readPlan(st: StreamState, nowMs: number, yesterdayMs: number): Array<{ since: string; at?: string; carry: boolean }> {
  const from = st.last ? Math.min(Date.parse(st.last) - OVERLAP_MS, yesterdayMs) : nowMs - FIRST_DAYS * 86_400_000;
  return [...(st.pending ? [{ since: st.pending.since, at: st.pending.at, carry: true }] : []), { since: new Date(from).toISOString(), carry: false }];
}

/** Is this an account the work sync reads? */
export function countsWork(connector: Pick<Connector, "provider">): boolean {
  return !!workSourceFor(connector.provider);
}

/** Does the owner allow the reads it needs? */
export function allowsWork(connector: Pick<Connector, "provider" | "allowed_tools">): boolean {
  const source = workSourceFor(connector.provider);
  if (!source) return false;
  const allowed = new Set(connector.allowed_tools ?? []);
  return source.needs.every((t) => allowed.has(t));
}

/** Is it switched on: in an enabled Your work, counted collection. */
export function workSyncOn(connectorId: string, collections: Collection[]): boolean {
  return collections.some((c) => c.recipe === RECIPE && c.enabled && c.connector_ids.includes(connectorId));
}

/** How accounts are opened: the MCP client's, unless a test swaps it (at the MCP client: callTool still runs). */
let opener: (id: string) => Promise<OpenConnector> = openConnector;
export function useWorkOpener(open: ((id: string) => Promise<OpenConnector>) | null): void {
  opener = open ?? openConnector;
}

export interface WorkSyncOptions {
  budgetMs: number;
  clock?: () => number;
  /** Tests: how the account is opened and called (the MCP client's by default). */
  open?: (id: string) => Promise<OpenConnector>;
  call?: (open: OpenConnector, tool: string, args: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>;
}

export interface WorkSyncResult {
  /** failed: a reply Athena didn't recognise; blocked: the owner has a step to take. */
  state: "checked" | "waiting" | "off" | "busy" | "blocked" | "failed";
  issues: number;
  prs: number;
  updated: number;
  read: number;
  message?: string;
  resume_at?: string;
}

/** A tool's error reply, as an error waitAfter understands. */
function toolError(text: string): Error & { status?: number } {
  const e = new Error("The account's tool answered with an error") as Error & { status?: number };
  if (/rate.?limit|too many requests|\b429\b/i.test(text)) e.status = 429;
  else if (/unauthori[sz]ed|\b401\b|bad credentials|invalid token/i.test(text)) e.status = 401;
  else if (/\b5\d\d\b|unavailable|timed? ?out/i.test(text)) e.status = 503;
  return e;
}

/** Read one account: each stream the owner allows, from its last point. */
export async function syncWork(connectorId: string, opts: WorkSyncOptions): Promise<WorkSyncResult> {
  const clock = opts.clock ?? Date.now;
  const started = clock();
  const iso = (ms = clock()) => new Date(ms).toISOString();
  const none = (state: WorkSyncResult["state"], extra: Partial<WorkSyncResult> = {}): WorkSyncResult => ({ state, issues: 0, prs: 0, updated: 0, read: 0, ...extra });
  const connector = await getConnector(connectorId).catch(() => null);
  const source = connector ? workSourceFor(connector.provider) : undefined;
  if (!connector || !source || !allowsWork(connector)) return none("off");
  // Switched off: no collection reads it, so nothing is opened or called.
  if (!workSyncOn(connectorId, await listCollections())) return none("off");
  const stored = await getWorkSync(connectorId);
  if (stored?.resume_at && stored.resume_at > iso()) return none("waiting", { message: stored.error, resume_at: stored.resume_at });
  if (!(await claim(connectorId, iso(started + opts.budgetMs + 120_000), iso()))) return none("busy");

  const tz = await getOwnerTimeZone();
  const today = zonedToday(new Date(clock()), tz);
  const yesterday = zonedToInstant(addDays(today, -1), "00:00", tz).getTime();
  const streams: Record<string, StreamState> = structuredClone(stored?.streams ?? {});
  const out = none("checked");
  const allowed = new Set(connector.allowed_tools);
  let open: OpenConnector | null = null;
  const call = async (tool: string, args: Record<string, unknown>) => {
    if (!allowed.has(tool)) throw new Error(`${tool} isn't allowed`);
    const r = await (opts.call ?? ((o, t, a) => callTool(o, t, a, { full: true })))(open!, tool, args);
    if (r.isError) throw toolError(r.text);
    return r.text;
  };
  const over = () => clock() - started > opts.budgetMs;
  const key = storageKeyOf(connector.provider);
  let known: Promise<Map<string, WorkItem>> | null = null;
  const lookups = { left: MAX_LOOKUPS };

  try {
    open = await (opts.open ?? opener)(connectorId);
    const me = await source.me(call);
    for (const stream of source.streams(allowed)) {
      const st = (streams[stream] ??= {});
      const memo = st.not_mine ?? {};
      const ctx = { call, allowed, me, lookups, over, memo, key: (id: string) => workKey(key, id), known: () => (known ??= readWorkItems({ source: key }).then((r) => new Map(r.items.map((i) => [i.id, i])))) };
      // A read left part-way first (older changes), then the recent ones.
      const runs = readPlan(st, started, yesterday);
      delete st.pending;
      for (const r of runs) {
        let cursor = r.at;
        for (let n = 0; n < MAX_PAGES; n++) {
          const page = await source.read(ctx, { stream, since: r.since, cursor, size: PAGE_SIZE });
          for (const i of page.items) if (i.source !== key) throw new Error(`${connector.provider} returned work from ${i.source}`);
          out.read += page.read;
          const w = await saveWorkItems(page.items, { provenance: provenanceFromConnector(connector, "sync") });
          out.issues += w.issues;
          out.prs += w.prs;
          out.updated += w.updated;
          if (page.newest && (!st.last || page.newest > st.last)) st.last = page.newest;
          cursor = page.next;
          if (!cursor) break;
          if (over() || n === MAX_PAGES - 1) {
            st.pending = { since: r.since, at: cursor };
            break;
          }
        }
        // Stopped part-way: carried on next run, before anything newer (which the next run's recent read covers).
        if (st.pending || over()) break;
      }
      if (Object.keys(memo).length) st.not_mine = memo;
    }
    // Keep a week of "not mine" checks: older ones fall out of every read window anyway.
    for (const st of Object.values(streams)) if (st.not_mine) st.not_mine = Object.fromEntries(Object.entries(st.not_mine).filter(([, u]) => Date.parse(u) > clock() - 8 * 86_400_000));
    await patchState(connectorId, { streams, last_at: iso(), lease_until: undefined, resume_at: undefined, error: undefined });
    console.log(`Athena work sync (${connector.provider}): ${out.read} read, ${out.issues} issues and ${out.prs} pull requests new, ${out.updated} changed`);
    return out;
  } catch (error) {
    if (error instanceof ShapeUnknown) {
      // Nothing from this reply was stored; the account is failed with a plain error until a run reads it cleanly.
      await patchState(connectorId, { streams, lease_until: undefined, error: error.message });
      console.error(`Athena work sync (${connector.provider}): a reply in a shape Athena doesn't know${error.detail ? `: ${error.detail}` : ""}`);
      return { ...out, state: "failed", message: error.message };
    }
    const w = error instanceof ConnectorNeedsSignIn ? { ms: 0, status: 401, message: `${connector.name} needs signing in again`, owner: true } : waitAfter(error, connector.name);
    if (w.owner) {
      await patchState(connectorId, { streams, lease_until: undefined });
      console.error(`Athena work sync (${connector.provider}): needs the owner`);
      return { ...out, state: "blocked", message: w.message };
    }
    const resume = iso(clock() + w.ms);
    await patchState(connectorId, { streams, lease_until: undefined, resume_at: resume, error: w.message });
    console.error(`Athena work sync (${connector.provider}): stopped${w.status ? ` (${w.status})` : ""}, trying again later`);
    return { ...out, state: "waiting", message: w.message, resume_at: resume };
  } finally {
    await open?.close().catch(() => undefined);
  }
}

// ---------- A run (runner.ts) ----------

export interface WorkSyncRun {
  status: "succeeded" | "failed";
  summary: string;
  error?: string;
  stats: RunStatsJson;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString(ownerLocale())} ${n === 1 ? one : many}`;
const clockTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString(ownerLocale(), { hour: "2-digit", minute: "2-digit", timeZone: tz });

/** "3 issues, 2 pull requests", or "Nothing new". */
export function workSyncLine(n: { issues: number; prs: number }): string {
  const parts = [n.issues ? plural(n.issues, "issue", "issues") : "", n.prs ? plural(n.prs, "pull request", "pull requests") : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "Nothing new";
}

/** One run: each chosen work account, read without a model. Counts only in the summary. */
export async function runWorkSync(collection: Pick<Collection, "connector_ids">, opts: Omit<WorkSyncOptions, "budgetMs"> = {}): Promise<WorkSyncRun> {
  const tz = await getOwnerTimeZone();
  const total = { issues: 0, prs: 0, updated: 0 };
  const blocked: string[] = [];
  const notes: string[] = [];
  let checked = 0;
  let accounts = 0;
  let failed = 0;
  for (const id of collection.connector_ids) {
    const c = await getConnector(id).catch(() => null);
    if (!c || !countsWork(c)) continue;
    accounts++;
    if (c.status === "needs_auth" || c.status === "pending") {
      blocked.push(id);
      continue;
    }
    if (!allowsWork(c)) {
      notes.push(`${c.name}: allow ${workSourceFor(c.provider)!.needs.join(" and ")} under What Athena can read`);
      continue;
    }
    const r = await syncWork(id, { ...opts, budgetMs: PER_ACCOUNT_MS }).catch((error): WorkSyncResult => {
      console.error("Athena work sync: a check failed", errorDetail(error));
      return { state: "waiting", issues: 0, prs: 0, updated: 0, read: 0, message: `Couldn't reach ${c.name}` };
    });
    total.issues += r.issues;
    total.prs += r.prs;
    total.updated += r.updated;
    if (r.state === "checked") checked++;
    if (r.state === "blocked") blocked.push(id);
    if (r.state === "failed") {
      failed++;
      notes.push(r.message ?? `${c.name} couldn't be read`);
    }
    if (r.state === "waiting" && r.message) notes.push(r.resume_at ? `${r.message} · trying again at ${clockTime(r.resume_at, tz)}` : r.message);
  }
  const stats: RunStatsJson = { issues_new: total.issues, prs_new: total.prs, work_updated: total.updated, accounts_checked: checked, waiting: notes.length, ...(blocked.length ? { blocked_by: blocked } : {}) };
  const summary = [workSyncLine(total), ...notes].join(". ");
  if (!accounts) return { status: "failed", summary: "", error: "None of these accounts has issues or pull requests Athena can count. Add one that does.", stats };
  if (!checked && failed) return { status: "failed", summary, error: notes.join(". "), stats };
  if (!checked && blocked.length === accounts) return { status: "failed", summary, error: "Every account needs signing in again.", stats };
  return { status: "succeeded", summary, stats };
}
