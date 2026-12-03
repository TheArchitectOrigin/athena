/**
 * Where things came from (lib/provenance-read.ts), for the app: one item's source and account, and what a source or
 * an account brought in. Sample mode makes it up from its sample items' own `source` words and its three sample
 * accounts (db/item-accounts.ts), so the screens show it; nothing is fetched.
 */
import { isSampleMode, request } from "./api";
import { SAMPLE_ACCOUNTS } from "./item-accounts";
import { SOURCE_MANIFESTS } from "#sources/index";
import { storageKeyOf } from "#lib/sources/types";
import type { Via } from "#lib/provenance";
import type { ProvenanceItem, ProvenanceSummary, ResolvedProvenance } from "#lib/provenance-words";

export type { ProvenanceItem, ProvenanceSummary, ResolvedProvenance } from "#lib/provenance-words";

/** Whose items: a source (its manifest id) or an account. */
export type ProvenanceOf = { source: string } | { account: string };

const known = new Map<string, Promise<ResolvedProvenance | null>>();

/** Where one item came from; null when that isn't known. Kept for the visit: it doesn't change. */
export function itemProvenance(kind: string, id: string): Promise<ResolvedProvenance | null> {
  const key = `${kind}:${id}`;
  let p = known.get(key);
  if (!p) {
    p = isSampleMode()
      ? sampleItems().then((all) => all.find((x) => x.item.kind === kind && x.item.id === id)?.from ?? null)
      : request<{ provenance: ResolvedProvenance | null }>(`/provenance/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`).then((r) => r.provenance);
    // A failed read isn't kept: the next sheet asks again.
    p.catch(() => known.delete(key));
    known.set(key, p);
  }
  return p;
}

/** What a source or an account brought in: counts by kind, and the newest items a page at a time. */
export async function provenanceOf(of: ProvenanceOf, opts: { kind?: string | null; before?: string | null; limit?: number } = {}): Promise<ProvenanceSummary> {
  if (isSampleMode()) return sampleSummary(of, opts);
  const qs = new URLSearchParams();
  if (opts.kind) qs.set("kind", opts.kind);
  if (opts.before) qs.set("before", opts.before);
  if (opts.limit) qs.set("limit", String(opts.limit));
  const path = "source" in of ? `/sources/${encodeURIComponent(of.source)}/provenance` : `/connectors/${encodeURIComponent(of.account)}/provenance`;
  return request<ProvenanceSummary>(`${path}${qs.size ? `?${qs}` : ""}`);
}

// ---------- sample mode ----------

/** Sample mode's accounts, in db/item-accounts.ts's order: a work tracker, a mailbox and a calendar. */
const [WORK, MAIL, CALENDAR] = SAMPLE_ACCOUNTS;

function sampleSource(id: string): ResolvedProvenance["source"] {
  const m = SOURCE_MANIFESTS.find((x) => x.id === id);
  return m ? { id: m.id, key: storageKeyOf(m.id), label: m.label } : null;
}

/** A sample item's provenance, from the words its own `source` holds. Null for Athena's own (a briefing). */
export function sampleFrom(source: string | null | undefined): ResolvedProvenance | null {
  const s = (source ?? "").toLowerCase();
  const via = (v: Via, sourceId?: string, a?: (typeof SAMPLE_ACCOUNTS)[number]): ResolvedProvenance => ({
    via: v,
    source: sourceId ? sampleSource(sourceId) : null,
    account: a ? { id: a.id, name: a.name, label: a.label ?? "", provider: a.provider } : null,
  });
  if (s.startsWith("calendar-meetings")) return via("sync", CALENDAR.provider, CALENDAR);
  if (s.startsWith("email-digest") || s === "email") return via("email", MAIL.provider, MAIL);
  if (s === "work-activity") return via("sync", WORK.provider, WORK);
  if (s === "manual" || s === "app") return via("manual");
  if (s === "assistant") return via("ask");
  if (s === "extension") return via("extension");
  if (s === "share-target" || s === "shortcut") return via("share");
  const m = SOURCE_MANIFESTS.find((x) => x.id === s || storageKeyOf(x.id) === s);
  return m ? via("sync", m.id) : null;
}

interface SampleItem {
  item: ProvenanceItem;
  from: ResolvedProvenance | null;
}

/** Every sample item that says where it's from, loaded only in sample mode. */
async function sampleItems(): Promise<SampleItem[]> {
  const [{ sampleEvents, sampleNotes }, { sampleCommitments, sampleReading }, { samplePurchases }, { sampleSavedPage }] = await Promise.all([import("./sample-data"), import("./sample-memory"), import("./sample-trips"), import("./sample-saved")]);
  const out: SampleItem[] = [];
  const add = (kind: string, id: string, title: string, at: string, source: string | null | undefined, day: string | null = null) => out.push({ item: { kind, id, title, day, at }, from: sampleFrom(source) });
  for (const n of sampleNotes()) add("note", n.id, n.title, n.created_at, n.source);
  // Dates come from a calendar unless a person's birthday holds them.
  for (const e of sampleEvents()) add("event", e.id, e.title, e.created_at, e.source ?? (e.person_id ? null : "calendar-meetings"), e.date);
  for (const c of sampleCommitments()) add("todo", c.id, c.title, c.created_at, c.source, c.due_on);
  for (const r of sampleReading()) add("watch", r.id, r.title, r.created_at, r.source);
  for (const p of samplePurchases()) add("purchase", p.id, p.retailer, p.created_at, p.source, p.ordered_on);
  for (const s of sampleSavedPage({}).items) add("saved", s.id, s.title ?? s.quote ?? s.url ?? "", s.saved_at, s.source);
  return out;
}

async function sampleSummary(of: ProvenanceOf, opts: { kind?: string | null; before?: string | null; limit?: number }): Promise<ProvenanceSummary> {
  const mine = (await sampleItems())
    .filter(({ from }) => from && ("source" in of ? from.source?.id === of.source : from.account?.id === of.account))
    .map((x) => x.item)
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const counts = new Map<string, number>();
  for (const i of mine) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1);
  const shown = mine.filter((i) => !opts.kind || i.kind === opts.kind);
  const start = opts.before ? Number(opts.before) : 0;
  const limit = opts.limit ?? 20;
  const items = shown.slice(start, start + limit);
  await new Promise((r) => setTimeout(r, 200));
  return { counts: [...counts].map(([kind, count]) => ({ kind, count })), total: mine.length, items, next: start + limit < shown.length ? String(start + limit) : null };
}
