/**
 * Provenance in words, and the kinds of thing a source or account can bring in. Pure, with no imports beyond types,
 * so the server (lib/provenance-read.ts), the MCP tool and the app all say it the same way.
 *
 * A line on an item: "From Monzo · synced", "From Work Gmail · email", "Added by hand". Nothing when nothing is known:
 * a row with no provenance says nothing rather than "unknown".
 */
import type { Via } from "./provenance";

/** A provenance with its source and account named (lib/provenance-read.ts resolveProvenance). */
export interface ResolvedProvenance {
  via: Via | null;
  /** The source, by its manifest: id, storage key (its id with underscores) and label. */
  source: { id: string; key: string; label: string } | null;
  /** The account it came through, while that account is still there. */
  account: { id: string; name: string; label: string; provider: string } | null;
}

/** How it arrived, after a source's name: "From Monzo · synced". */
export const VIA_AFTER: Record<Via, string> = {
  sync: "synced",
  import: "imported",
  email: "email",
  ask: "added by Ask",
  flow: "added by a flow",
  recipe: "collected",
  manual: "added by hand",
  extension: "browser extension",
  share: "shared",
};

/** How it arrived, with no source to name. Sync and email alone say nothing worth a line. */
const VIA_ALONE: Partial<Record<Via, string>> = {
  import: "Imported",
  ask: "Added by Ask",
  flow: "Added by a flow",
  recipe: "Collected",
  manual: "Added by hand",
  extension: "From the browser extension",
  share: "Shared to Athena",
};

/** Who it's from, in a word: the account's name when it's still there, else the source's. */
export function provenanceFrom(p: Pick<ResolvedProvenance, "source" | "account">): string | null {
  return p.account?.name.trim() || p.source?.label || null;
}

/** The quiet line on an item, or null when there's nothing known to say. */
export function provenanceText(p: ResolvedProvenance | null | undefined): string | null {
  if (!p) return null;
  const from = provenanceFrom(p);
  if (from) return p.via ? `From ${from} · ${VIA_AFTER[p.via]}` : `From ${from}`;
  return p.via ? (VIA_ALONE[p.via] ?? null) : null;
}

/** A kind of thing a source or account can bring in. */
export interface ProvenanceKind {
  /** As the API names it: note, todo, watch, purchase… */
  kind: string;
  one: string;
  many: string;
  /** The athena:// link kind it opens as (app/src/lib/app-links.ts), when it has one. */
  open?: string;
}

/** In the order a page lists them when their counts tie. */
export const PROVENANCE_KINDS: readonly ProvenanceKind[] = [
  { kind: "note", one: "note", many: "notes", open: "note" },
  { kind: "event", one: "event", many: "events", open: "event" },
  { kind: "todo", one: "to-do", many: "to-dos", open: "todo" },
  { kind: "watch", one: "Watch & read title", many: "Watch & read titles", open: "watch" },
  { kind: "purchase", one: "order", many: "orders", open: "purchase" },
  { kind: "trip", one: "trip", many: "trips", open: "trip" },
  { kind: "booking", one: "booking", many: "bookings" },
  { kind: "saved", one: "saved item", many: "saved items", open: "saved" },
  { kind: "day", one: "entry in Days", many: "entries in Days" },
  { kind: "person", one: "person", many: "people", open: "person" },
  { kind: "organisation", one: "organisation", many: "organisations", open: "organisation" },
  { kind: "project", one: "project", many: "projects", open: "project" },
  { kind: "asset", one: "life admin item", many: "life admin items", open: "asset" },
  { kind: "fact", one: "fact", many: "facts" },
  { kind: "interaction", one: "catch-up", many: "catch-ups" },
  { kind: "identity", one: "contact detail", many: "contact details" },
  { kind: "suggestion", one: "suggestion", many: "suggestions" },
  { kind: "work", one: "issue or pull request", many: "issues and pull requests" },
  { kind: "health", one: "day of health data", many: "days of health data" },
  { kind: "places", one: "day of places", many: "days of places" },
  { kind: "money", one: "day of spending", many: "days of spending" },
  { kind: "home", one: "meter reading", many: "meter readings" },
  { kind: "metric", one: "measurement", many: "measurements" },
  { kind: "tracker", one: "tracker reading", many: "tracker readings" },
];

export const provenanceKind = (kind: string): ProvenanceKind | undefined => PROVENANCE_KINDS.find((k) => k.kind === kind);

/** "12 notes", "1 to-do". */
export function kindCount(kind: string, n: number): string {
  const k = provenanceKind(kind);
  if (!k) return String(n);
  return `${n.toLocaleString("en-GB")} ${n === 1 ? k.one : k.many}`;
}

/** One item a source or account brought in. */
export interface ProvenanceItem {
  kind: string;
  id: string;
  title: string;
  /** Its own date (an event's, a day entry's), when it has one. */
  day: string | null;
  /** When it arrived. */
  at: string;
}

/** A page of items, and where the next one starts (null at the end). */
export interface ProvenancePage {
  items: ProvenanceItem[];
  next: string | null;
}

/** What GET /api/sources/:id/provenance and /api/connectors/:id/provenance send. */
export interface ProvenanceSummary extends ProvenancePage {
  counts: KindCount[];
  total: number;
}

/** One count per kind, as the API sends them. */
export interface KindCount {
  kind: string;
  count: number;
}

/** Biggest first; ties in PROVENANCE_KINDS' order. Kinds with none are left out. */
export function sortCounts(counts: readonly KindCount[]): KindCount[] {
  const at = (k: string) => {
    const i = PROVENANCE_KINDS.findIndex((x) => x.kind === k);
    return i < 0 ? PROVENANCE_KINDS.length : i;
  };
  return counts.filter((c) => c.count > 0).sort((a, b) => b.count - a.count || at(a.kind) - at(b.kind));
}

/** "34 notes, 12 events and 3 to-dos": the biggest few in a sentence, the rest as "and N more". */
export function countsSentence(counts: readonly KindCount[], most = 3): string {
  const sorted = sortCounts(counts);
  if (!sorted.length) return "Nothing yet";
  const shown = sorted.slice(0, most).map((c) => kindCount(c.kind, c.count));
  const rest = sorted.slice(most).reduce((n, c) => n + c.count, 0);
  if (rest) shown.push(`${rest.toLocaleString("en-GB")} more`);
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0];
}
