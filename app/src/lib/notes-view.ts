/**
 * How the Notes list is laid out: its sort, its groups and its filters, and
 * how the navigator orders tags (components/notes-nav.ts). Picked from the
 * View menu in Notes (views/notes.ts) and kept on this device, so Notes opens
 * the way it was left.
 *
 *   sort     Edited, Created or Title, newest or A–Z first (or the reverse)
 *   group    by day, folder, type, source or first tag, or one list
 *   filter   one type of note, and how recently it was edited
 *   tags     the navigator's tags by name, or most used first
 *
 * The functions here are pure: notes in, notes out.
 */

import { dayBucket, type DayBucket } from "./format";
import { tagParts } from "./note-tree";
import type { NoteType } from "../types";
import { collator as collatorFor } from "../../../lib/region";

export type NotesSort = "updated" | "created" | "title";
export type NotesDir = "desc" | "asc";
export type NotesGroup = "day" | "folder" | "type" | "source" | "tag" | "none";
export type NotesSince = "any" | "week" | "month" | "year";
export type TagOrder = "name" | "count";

export interface NotesView {
  sort: NotesSort;
  /** desc: newest first, or Z–A for Title; asc: oldest first, or A–Z for Title. */
  dir: NotesDir;
  group: NotesGroup;
  type: NoteType | "all";
  since: NotesSince;
  tagOrder: TagOrder;
}

export const DEFAULT_VIEW: NotesView = { sort: "updated", dir: "desc", group: "day", type: "all", since: "any", tagOrder: "name" };

export const SORT_LABEL: Record<NotesSort, string> = { updated: "Edited", created: "Created", title: "Title" };
export const GROUP_LABEL: Record<NotesGroup, string> = { day: "Day", folder: "Folder", type: "Type", source: "Source", tag: "Tag", none: "None" };
export const SINCE_LABEL: Record<NotesSince, string> = { any: "Any time", week: "Past week", month: "Past month", year: "Past year" };
/** Each type in the order the Type groups come in, named as Notes names it. */
export const TYPE_LABEL: Record<NoteType, string> = { note: "Notes", capture: "Captures", daily: "Daily notes", project: "Projects", area: "Areas" };
export const TYPES = Object.keys(TYPE_LABEL) as NoteType[];

/** The direction's words for the sort: "Newest" or "A–Z" first. */
export const dirLabel = (sort: NotesSort, dir: NotesDir): string => (sort === "title" ? (dir === "asc" ? "A–Z" : "Z–A") : dir === "desc" ? "Newest" : "Oldest");

const KEY = "athena.notes.view";
const pick = <T extends string>(v: unknown, ok: readonly T[], fallback: T): T => (typeof v === "string" && (ok as readonly string[]).includes(v) ? (v as T) : fallback);

/** A stored view, with anything missing or unknown back at its default. */
export function parseView(raw: unknown): NotesView {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sort: pick(o.sort, ["updated", "created", "title"], DEFAULT_VIEW.sort),
    dir: pick(o.dir, ["desc", "asc"], DEFAULT_VIEW.dir),
    group: pick(o.group, ["day", "folder", "type", "source", "tag", "none"], DEFAULT_VIEW.group),
    type: pick(o.type, ["all", ...TYPES], DEFAULT_VIEW.type),
    since: pick(o.since, ["any", "week", "month", "year"], DEFAULT_VIEW.since),
    tagOrder: pick(o.tagOrder, ["name", "count"], DEFAULT_VIEW.tagOrder),
  };
}

let view: NotesView | null = null;
const subs = new Set<(v: NotesView) => void>();

export function notesView(): NotesView {
  if (view) return view;
  try {
    view = parseView(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    view = { ...DEFAULT_VIEW };
  }
  return view;
}

/** Change the view, keep it on this device, and tell the list and the navigator. */
export function setNotesView(patch: Partial<NotesView>): void {
  view = parseView({ ...notesView(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(view));
  } catch {
    // private window: kept until reload
  }
  for (const fn of subs) fn(view);
}

export function onNotesView(fn: (v: NotesView) => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Whether anything in the list differs from the default (the navigator's tag order doesn't count). */
export const viewChanged = (v: NotesView): boolean => v.sort !== DEFAULT_VIEW.sort || v.dir !== DEFAULT_VIEW.dir || v.group !== DEFAULT_VIEW.group || filtered(v);
/** Whether a filter is hiding notes. */
export const filtered = (v: NotesView): boolean => v.type !== "all" || v.since !== "any";

// ---------- Sorting, filtering, grouping ----------

interface Viewable {
  id: string;
  title: string;
  body: string;
  type: NoteType;
  source: string | null;
  tags: string[];
  folder_id?: string | null;
  created_at: string;
  updated_at: string;
}

const collator = () => collatorFor({ numeric: true, sensitivity: "base" });
const DAY = 86_400_000;
const SINCE_DAYS: Record<Exclude<NotesSince, "any">, number> = { week: 7, month: 30, year: 365 };

/** The date the sort and the day groups go by. */
export const viewDate = (v: Pick<NotesView, "sort">, n: Pick<Viewable, "created_at" | "updated_at">): string => (v.sort === "created" ? n.created_at : n.updated_at);

export function filterNotes<N extends Viewable>(notes: N[], v: NotesView, now = Date.now()): N[] {
  const from = v.since === "any" ? null : now - SINCE_DAYS[v.since] * DAY;
  return notes.filter((n) => (v.type === "all" || n.type === v.type) && (from === null || Date.parse(n.updated_at) >= from));
}

/**
 * Sorted by the view. `titleOf` is the title as the list shows it (a note
 * with none goes by its first line); ties fall back to newest edited.
 */
export function sortNotes<N extends Viewable>(notes: N[], v: NotesView, titleOf: (n: N) => string = (n) => n.title): N[] {
  const sign = v.dir === "asc" ? 1 : -1;
  const byEdit = (a: N, b: N) => b.updated_at.localeCompare(a.updated_at);
  const cmp =
    v.sort === "title"
      ? (a: N, b: N) => {
          const ta = titleOf(a).trim();
          const tb = titleOf(b).trim();
          // Untitled notes go last either way.
          if (!ta !== !tb) return ta ? -1 : 1;
          return sign * collator().compare(ta, tb) || byEdit(a, b);
        }
      : (a: N, b: N) => sign * viewDate(v, a).localeCompare(viewDate(v, b)) || byEdit(a, b);
  return [...notes].sort(cmp);
}

export interface NoteGroup<N> {
  /** Kept with the group's fold on this device: a day's own name ("Today"), else "<group>:<key>". */
  key: string;
  label: string;
  notes: N[];
}

const DAYS: DayBucket[] = ["Today", "Yesterday", "Previous 7 days", "Previous 30 days", "Older"];

export interface GroupWords {
  /** A folder's name, with the folders above it: "Work / Clients". */
  folder: (id: string) => string | null;
  /** A source's name: "Manual", "Granola". */
  source: (key: string | null) => string;
}

/**
 * Sorted notes in groups, each keeping the sort. Days run in the sort's
 * direction; folders, sources and tags by name, with the notes in none last.
 * A note with several tags sits under its first, so it's listed once.
 */
export function groupNotes<N extends Viewable>(sorted: N[], v: NotesView, words: GroupWords, now = new Date()): NoteGroup<N>[] {
  if (v.group === "none") return sorted.length ? [{ key: "none", label: "", notes: sorted }] : [];
  const groups = new Map<string, NoteGroup<N>>();
  const add = (key: string, label: string, n: N) => {
    const g = groups.get(key) ?? { key, label, notes: [] };
    g.notes.push(n);
    groups.set(key, g);
  };
  for (const n of sorted) {
    if (v.group === "day") {
      const b = dayBucket(viewDate(v, n), now);
      add(b, b, n);
    } else if (v.group === "folder") {
      const name = n.folder_id ? words.folder(n.folder_id) : null;
      add(`folder:${name ? n.folder_id : ""}`, name ?? "Not in a folder", n);
    } else if (v.group === "type") {
      add(`type:${n.type}`, TYPE_LABEL[n.type] ?? n.type, n);
    } else if (v.group === "source") {
      add(`source:${n.source ?? ""}`, words.source(n.source || null), n);
    } else {
      const first = n.tags.map((t) => tagParts(t)[0]).find(Boolean);
      add(`tag:${first?.toLowerCase() ?? ""}`, first ? `#${first}` : "Untagged", n);
    }
  }
  const list = [...groups.values()];
  if (v.group === "day") {
    const order = v.sort !== "title" && v.dir === "asc" ? [...DAYS].reverse() : DAYS;
    return list.sort((a, b) => order.indexOf(a.key as DayBucket) - order.indexOf(b.key as DayBucket));
  }
  if (v.group === "type") return list.sort((a, b) => TYPES.indexOf(a.key.slice(5) as NoteType) - TYPES.indexOf(b.key.slice(5) as NoteType));
  // By name, with the notes in no folder, from no source or with no tag last.
  const rest = (g: NoteGroup<N>) => g.key.endsWith(":");
  return list.sort((a, b) => Number(rest(a)) - Number(rest(b)) || collator().compare(a.label, b.label));
}
