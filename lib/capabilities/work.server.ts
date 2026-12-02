/**
 * The server half of the `work` capability (lib/capabilities/work.ts): what a source implements so the work sync
 * (netlify/lib/connectors/work-sync.ts) can count its owner's work, and the entry that makes defineServer require it.
 *
 * A source reads through its own MCP tools with fixed arguments, never Claude, and parses each reply with a parser
 * pinned in its sources/<id>/server.ts. The driver owns everything else: which accounts run, the read window, paging
 * state, leases, waits after errors, storage and the run's summary. A source only says:
 *  - needs: the tools it can't count without; extra: ones that add detail when the owner allows them.
 *  - streams: what it reads, each paged and remembered on its own ("issues"; "opened", "reviewed", "merged").
 *  - me(): who the owner is on that service, from its own tools.
 *  - read(): one page of one stream, changed since a time, from a cursor. Only the owner's own work comes back.
 */
import type { WorkItem } from "./work";

/** Call one of the account's tools. Throws when the tool isn't allowed or answers with an error. */
export type WorkCall = (tool: string, args: Record<string, unknown>) => Promise<string>;

/** The owner on the service: an opaque id the source matches its own records against (a user id, a login). */
export interface WorkMe {
  id: string;
}

export interface WorkReadContext {
  call: WorkCall;
  /** The tools the owner allows on this account. */
  allowed: ReadonlySet<string>;
  me: WorkMe;
  /** What's already stored from this source, by id (loaded once a run, on first use). */
  known(): Promise<Map<string, WorkItem>>;
  /** Extra lookups (a review count, who merged it) left in this run, shared across streams. A source takes one per call. */
  lookups: { left: number };
  /** The account's share of the run is spent: stop extra lookups and return what's read. */
  over(): boolean;
  /** This stream's memory between runs: a key (from `key`) → a time. Kept a week. Times and hashes only. */
  memo: Record<string, string>;
  /** An id hashed as storage hashes it, so the memo never holds one readable. */
  key(id: string): string;
}

/** One page of a stream. */
export interface WorkPage {
  /** The owner's own work on the page, as stored. */
  items: WorkItem[];
  /** How many records the page held, kept or not. */
  read: number;
  /** Where the next page starts; absent on the last page. */
  next?: string;
  /** The newest change seen on the page (ISO): the next run reads from a little before it. */
  newest?: string;
}

export interface WorkSource {
  needs: readonly string[];
  extra?: readonly string[];
  /** The streams it reads with these tools allowed, in order. */
  streams(allowed: ReadonlySet<string>): string[];
  me(call: WorkCall): Promise<WorkMe>;
  read(ctx: WorkReadContext, page: { stream: string; since: string; cursor?: string; size: number }): Promise<WorkPage>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    work: WorkSource;
  }
}
