/**
 * The owner's own work, counted (migrations 0066 and 0102): issues assigned
 * to them and pull requests they opened, reviewed or merged, from every
 * source that provides `work` (lib/capabilities/work.ts), as the work sync
 * read them (netlify/lib/connectors/work-sync.ts), with no model in between.
 *
 * One row per item in work_items, keyed by its source's storage key and a
 * hash of its id, so a re-read replaces it and never adds a second copy.
 * Everything about the item (title, project, team, repo, times) is one sealed
 * JSON value: the table holds a source, a hash, a kind and ciphertext.
 * Nothing about anyone else is ever stored: each source's parser drops a
 * teammate's issue or a PR's author before it gets here, and saveWorkItems
 * refuses a record the contract's workItemProblem refuses.
 *
 * The page (GET /api/life/work, lib/work-stats.ts) and Ask's `work` tool
 * read it back through readWorkItems.
 */
import { provenanceFill, provenanceValues, type Provenance } from "./provenance";
import { createHash } from "node:crypto";
import { currentKeyId, dataKeyConfigured, DataKeyMissing, openStrict, sealText } from "./data-box";
import { qRaw } from "./db";
import { workItemProblem, type WorkItem } from "./capabilities/work";

export type { WorkIssue, WorkItem, WorkKind, WorkPr } from "./capabilities/work";

/** The row's key: a hash of the source and the item's id, so no id or repo name sits readable in the table. */
export const workKey = (source: string, id: string) => createHash("sha256").update(`${source}\u0000${id}`).digest("base64url").slice(0, 22);

/** The stored value: undefined fields left out, so it (and its comparison) is stable. */
const defined = (i: WorkItem): WorkItem => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)) as unknown as WorkItem;

/**
 * An item that is the owner's own and fits the contract, or null: the last check before storage. A record that names
 * anyone (an author, an assignee) is refused outright, not trimmed: a parser that let one through is wrong.
 */
export function ownItem(i: WorkItem): WorkItem | null {
  return workItemProblem(defined(i)) ? null : i;
}

/** What a save did, with each kind's new items as the run counts them. */
export interface SavedWork {
  created: number;
  updated: number;
  unchanged: number;
  issues: number;
  prs: number;
}

/** Save items: new ones added, changed ones replaced, the same left alone. Needs the data key. */
export async function saveWorkItems(
  items: WorkItem[],
  /** provenance: which source and account the items came from, and how (lib/provenance.ts). */
  opts: { provenance?: Provenance | null } = {},
): Promise<SavedWork> {
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  const n: SavedWork = { created: 0, updated: 0, unchanged: 0, issues: 0, prs: 0 };
  const kept = items.map(defined).filter((i) => !workItemProblem(i));
  if (!kept.length) return n;
  const keys = kept.map((i) => workKey(i.source, i.id));
  const rows = await qRaw<{ source: string; item_key: string; sealed: string }>(`SELECT source, item_key, sealed FROM work_items WHERE item_key = ANY($1::text[])`, [keys]);
  const prev = new Map(rows.map((r) => [`${r.source} ${r.item_key}`, r.sealed]));
  const kid = currentKeyId();
  for (let j = 0; j < kept.length; j++) {
    const i = kept[j];
    const value = JSON.stringify(i);
    const old = prev.get(`${i.source} ${keys[j]}`);
    if (old) {
      try {
        if (openStrict(old) === value && old.startsWith(`enc:v1:${kid}:`)) {
          n.unchanged++;
          continue;
        }
      } catch {
        // Unreadable under the current key: replaced.
      }
    }
    await qRaw(
      `INSERT INTO work_items (source, item_key, kind, sealed, source_id, connector_id, via) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (source, item_key) DO UPDATE SET sealed = EXCLUDED.sealed, kind = EXCLUDED.kind, updated_at = now(), ${provenanceFill("work_items")}`,
      [i.source, keys[j], i.kind, sealText(value), ...provenanceValues(opts.provenance)],
    );
    if (old) n.updated++;
    else {
      n.created++;
      if (i.kind === "issue") n.issues++;
      else n.prs++;
    }
  }
  return n;
}

/**
 * Every stored item, opened, with its kind from the row: items saved before the contract carried a kind read the
 * same. Ones that won't open (a key gone) are counted, not returned.
 */
export async function readWorkItems(opts: { source?: string; kind?: WorkItem["kind"] } = {}): Promise<{ items: WorkItem[]; unreadable: number }> {
  const where: string[] = [];
  const args: string[] = [];
  if (opts.source) where.push(`source = $${args.push(opts.source)}`);
  if (opts.kind) where.push(`kind = $${args.push(opts.kind)}`);
  const rows = await qRaw<{ kind: WorkItem["kind"]; sealed: string }>(`SELECT kind, sealed FROM work_items ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at`, args);
  const items: WorkItem[] = [];
  let unreadable = 0;
  for (const r of rows) {
    try {
      items.push({ ...(JSON.parse(openStrict(r.sealed)) as WorkItem), kind: r.kind } as WorkItem);
    } catch {
      unreadable++;
    }
  }
  return { items, unreadable };
}

/** Which sources (storage keys) have anything stored. */
export async function storedWorkSources(): Promise<string[]> {
  const rows = await qRaw<{ source: string }>(`SELECT DISTINCT source FROM work_items`);
  return rows.map((r) => r.source);
}
