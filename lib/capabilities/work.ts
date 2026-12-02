/**
 * The `work` capability: the owner's own issues and code reviews, counted for the Work page (#/work) with no model in
 * between. Pure: types, validators and the registry's view of which sources provide it. The server half (what a
 * source implements) is work.server.ts; the contract test every provider runs is work.test-kit.ts.
 *
 * A source that provides `work` says which kinds it counts in its manifest (`capabilities.work.kinds`):
 *  - "issues": issues assigned to the owner (Linear). Each is a WorkIssue.
 *  - "code-reviews": pull or merge requests the owner opened, reviewed or merged for someone else (GitHub).
 *    Each is a WorkPr.
 *
 * Every record carries `source`, the source's storage key, and an id that only that source reads. Stats, the page and
 * Ask key on the kind, never on the source. Nothing about another person is ever kept: workItemProblem refuses a record
 * that names one.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { storageKeyOf, STORAGE_KEY } from "../sources/types";

/** What a source counts. */
export const WORK_KINDS = ["issues", "code-reviews"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/** What a manifest says under `capabilities.work`. */
export interface WorkInfo {
  kinds: WorkKind[];
}

/** An issue's progress, whatever the source calls it. A source maps its own states onto these. */
export const WORK_STATE_TYPES = ["backlog", "unstarted", "started", "completed", "canceled"] as const;

/** An issue assigned to the owner. Times are ISO, UTC. */
export interface WorkIssue {
  kind: "issue";
  /** The source's storage key ("linear"). */
  source: string;
  /** The source's own id: opaque, read only by that source. */
  id: string;
  /** What people call it ("ENG-12"). */
  identifier?: string;
  title: string;
  url?: string;
  project?: string;
  project_id?: string;
  team?: string;
  /** The source's own name for its state ("In Review"). */
  state?: string;
  /** One of WORK_STATE_TYPES when the source says. */
  state_type?: string;
  created?: string;
  started?: string;
  completed?: string;
  canceled?: string;
  updated?: string;
  /** Points, when the source has them. */
  estimate?: number;
}

/** A pull or merge request the owner opened, or someone else's they reviewed or merged (its author isn't kept). */
export interface WorkPr {
  kind: "pr";
  source: string;
  /** "owner/repo#12"; a merge for someone else is its own record, "owner/repo#12:merged". */
  id: string;
  /** Where it lives, as people write it ("owner/repo", "group/project"). */
  repo: string;
  number: number;
  title: string;
  url?: string;
  role: "opened" | "reviewed" | "merged";
  opened?: string;
  merged?: string;
  closed?: string;
  updated?: string;
  draft?: boolean;
  /** Opened: reviews other people left, as a count. */
  reviews?: number;
  /** Reviewed: when the owner first reviewed it. */
  reviewed_at?: string;
}

export type WorkItem = WorkIssue | WorkPr;

/** Which record a kind of work makes. */
export const RECORD_OF: Record<WorkKind, WorkItem["kind"]> = { issues: "issue", "code-reviews": "pr" };

export const isIssue = (i: WorkItem): i is WorkIssue => i.kind === "issue";
export const isPr = (i: WorkItem): i is WorkPr => i.kind === "pr";

/** Keys a stored record never carries, whatever a source returns: people, and text the owner didn't write. */
export const NEVER_KEPT: ReadonlySet<string> = new Set(["author", "user", "assignee", "assigneeId", "assignees", "reviewers", "requested_reviewers", "creator", "createdBy", "createdById", "description", "body"]);

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const TIMES = ["created", "started", "completed", "canceled", "updated", "opened", "merged", "closed", "reviewed_at"] as const;

/** Null when the record is one Athena may keep, else why not. `source` is the storage key it must carry. */
export function workItemProblem(i: unknown, source?: string): string | null {
  if (!i || typeof i !== "object" || Array.isArray(i)) return "not a record";
  const o = i as Record<string, unknown>;
  if (typeof o.source !== "string" || !STORAGE_KEY.test(o.source)) return "no source storage key";
  if (source !== undefined && o.source !== source) return `from ${o.source}, not ${source}`;
  if (typeof o.id !== "string" || !o.id) return "no id";
  if (typeof o.title !== "string" || !o.title.trim()) return "no title";
  for (const k of Object.keys(o)) if (NEVER_KEPT.has(k)) return `names a person or carries text (${k})`;
  for (const k of TIMES) if (o[k] !== undefined && (typeof o[k] !== "string" || !ISO.test(o[k] as string))) return `${k} isn't an ISO time in UTC`;
  for (const [k, v] of Object.entries(o)) if (v === undefined) return `${k} is undefined: leave it out`;
  if (o.kind === "issue") {
    if (o.state_type !== undefined && !(WORK_STATE_TYPES as readonly string[]).includes(o.state_type as string)) return `state_type ${String(o.state_type)} isn't one of ${WORK_STATE_TYPES.join(", ")}`;
    if (o.estimate !== undefined && (typeof o.estimate !== "number" || !Number.isFinite(o.estimate))) return "estimate isn't a number";
    return null;
  }
  if (o.kind === "pr") {
    if (o.role !== "opened" && o.role !== "reviewed" && o.role !== "merged") return "role is opened, reviewed or merged";
    if (typeof o.repo !== "string" || !o.repo) return "no repo";
    if (typeof o.number !== "number" || !Number.isInteger(o.number) || o.number < 1) return "no number";
    if (o.reviews !== undefined && (typeof o.reviews !== "number" || o.reviews < 0)) return "reviews is a count";
    return null;
  }
  return "kind is issue or pr";
}

/** What a manifest's `capabilities.work` says, checked. Null when it isn't a valid WorkInfo. */
export function workInfo(m: { capabilities: Partial<Record<string, unknown>> }): WorkInfo | null {
  const w = m.capabilities.work as { kinds?: unknown } | undefined;
  if (!w || !Array.isArray(w.kinds) || !w.kinds.length) return null;
  if (!w.kinds.every((k) => (WORK_KINDS as readonly string[]).includes(k as string))) return null;
  return { kinds: w.kinds as WorkKind[] };
}

/** Every source that provides `work`, by provider id, with what it counts. From the registry. */
export function workSources(): Array<{ id: string; storageKey: string; label: string; kinds: WorkKind[] }> {
  return SOURCE_MANIFESTS.flatMap((m) => {
    const info = workInfo(m);
    return info && m.connections.some((c) => (c.provides as readonly string[]).includes("work")) ? [{ id: m.id, storageKey: storageKeyOf(m.id), label: m.label, kinds: info.kinds }] : [];
  });
}

/** What a provider counts: [] when it doesn't provide `work`. */
export function workKindsOf(provider: string): WorkKind[] {
  return workSources().find((s) => s.id === provider)?.kinds ?? [];
}

/** Does this provider count work? Ask reads such accounts live and never saves from them (lib/answer.ts). */
export function countsWorkFor(provider: string): boolean {
  return workKindsOf(provider).length > 0;
}

/** "the issues you closed", "the pull requests you opened, merged and reviewed": what the Work page counts from a source. */
export function workCountsWords(kinds: readonly WorkKind[]): string {
  const parts = [kinds.includes("issues") ? "the issues you closed" : "", kinds.includes("code-reviews") ? "the pull requests you opened, merged and reviewed" : ""].filter(Boolean);
  return parts.join(" and ") || "your own work";
}
