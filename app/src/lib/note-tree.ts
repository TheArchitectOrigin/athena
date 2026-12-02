/**
 * The Notes navigator's numbers and its tag tree (components/notes-nav.ts):
 * how many notes a folder holds itself and with what's inside it, and tags
 * as a tree, where "ai/agents" sits under "ai" the way Obsidian nests them.
 *
 * Pure: notes and folders in, plain objects out.
 */

import { descendants, type NoteFolder } from "../../../lib/note-folder-rules";
import { collator as collatorFor } from "../../../lib/region";

interface Countable {
  folder_id?: string | null;
  tags: string[];
}

/** A folder's own notes, and its notes with every folder inside it. */
export function folderCounts(folders: NoteFolder[], notes: Countable[]): Map<string, { own: number; total: number }> {
  const own = new Map<string, number>();
  for (const n of notes) if (n.folder_id) own.set(n.folder_id, (own.get(n.folder_id) ?? 0) + 1);
  const out = new Map<string, { own: number; total: number }>();
  for (const f of folders) {
    const total = [f, ...descendants(folders, f.id)].reduce((sum, x) => sum + (own.get(x.id) ?? 0), 0);
    out.set(f.id, { own: own.get(f.id) ?? 0, total });
  }
  return out;
}

export interface TagNode {
  /** The whole tag: "ai/agents". */
  path: string;
  /** Its last part: "agents". */
  name: string;
  /** Notes with this tag or one under it. */
  count: number;
  children: TagNode[];
}

const collator = () => collatorFor({ numeric: true, sensitivity: "base" });

/** "ai/agents" → ["ai", "agents"]; spaces round each part trimmed, empty parts dropped. */
export const tagParts = (tag: string): string[] =>
  tag
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);

/**
 * Tags as a tree, each counting the notes with it or a tag under it (a note
 * counts once): by name, or most used first ("count", ties by name).
 */
export function tagTree(notes: Countable[], order: "name" | "count" = "name"): TagNode[] {
  const roots: TagNode[] = [];
  const nodes = new Map<string, TagNode>();
  const seen = new Map<string, Set<Countable>>();
  for (const n of notes) {
    for (const tag of n.tags) {
      const parts = tagParts(tag);
      for (let i = 0; i < parts.length; i++) {
        const path = parts.slice(0, i + 1).join("/");
        const key = path.toLowerCase();
        let node = nodes.get(key);
        if (!node) {
          node = { path, name: parts[i], count: 0, children: [] };
          nodes.set(key, node);
          if (i === 0) roots.push(node);
          else nodes.get(parts.slice(0, i).join("/").toLowerCase())!.children.push(node);
        }
        const notesHere = seen.get(key) ?? new Set<Countable>();
        if (!notesHere.has(n)) {
          notesHere.add(n);
          node.count++;
        }
        seen.set(key, notesHere);
      }
    }
  }
  const sort = (list: TagNode[]) => {
    list.sort((a, b) => (order === "count" ? b.count - a.count : 0) || collator().compare(a.name, b.name));
    for (const t of list) sort(t.children);
  };
  sort(roots);
  return roots;
}

/** Whether a note has this tag, or one under it ("ai" matches "ai/agents"). Case doesn't matter. */
export function hasTag(note: Countable, tag: string): boolean {
  const want = tagParts(tag).join("/").toLowerCase();
  return note.tags.some((t) => {
    const have = tagParts(t).join("/").toLowerCase();
    return have === want || have.startsWith(`${want}/`);
  });
}

// ---------- Changing a tag on every note (Settings → Tags) ----------

const norm = (tag: string) => tagParts(tag).join("/").toLowerCase();

/** A tag typed in Settings, tidied as a note's own tag box tidies it: no "#", spaces round each part trimmed. */
export const cleanTag = (typed: string): string => tagParts(typed.trim().replace(/^#/, "")).join("/");

/** Why a new name for a tag won't do, or null. */
export function renameTagProblem(from: string, to: string): string | null {
  const clean = cleanTag(to);
  if (!clean) return "Give the tag a name.";
  if (clean.length > 100) return "That's too long for a tag.";
  const f = norm(from);
  const t = clean.toLowerCase();
  if (t !== f && t.startsWith(`${f}/`)) return "A tag can't go inside itself.";
  return null;
}

/** Keep the first of tags that read the same, whatever their case. */
function dedupe(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.filter((t) => {
    const k = norm(t);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * A note's tags with `from`, and every tag under it, renamed to sit under `to`
 * ("ai" to "ml" makes "ai/agents" "ml/agents"). A tag the note already has
 * is merged rather than doubled. Null when nothing changes.
 */
export function renameTagIn(tags: string[], from: string, to: string): string[] | null {
  const f = norm(from);
  const target = cleanTag(to);
  if (!f || !target) return null;
  let touched = false;
  const out = tags.map((t) => {
    const k = norm(t);
    if (k !== f && !k.startsWith(`${f}/`)) return t;
    touched = true;
    return [target, ...tagParts(t).slice(tagParts(from).length)].join("/");
  });
  if (!touched) return null;
  const next = dedupe(out);
  return next.join("\u0000") === tags.join("\u0000") ? null : next;
}

/** A note's tags without `tag` and every tag under it. Null when it has none of them. */
export function removeTagIn(tags: string[], tag: string): string[] | null {
  const f = norm(tag);
  const next = tags.filter((t) => {
    const k = norm(t);
    return k !== f && !k.startsWith(`${f}/`);
  });
  return next.length === tags.length ? null : next;
}

// ---------- Tag colours (db/tag-colours.ts; lib/tag-colours.ts on the server) ----------

/** How a tag's colour is keyed: lower case, parts trimmed, as lib/tag-colours.ts keys it. */
export const tagColourKey = (tag: string): string => norm(tag.replace(/^#/, ""));

/** A tag's own colour, else the nearest tag above it with one ("ai/agents" takes "ai"'s), else null. */
export function colourFor(map: Record<string, string>, tag: string): string | null {
  const parts = tagColourKey(tag).split("/");
  for (let i = parts.length; i > 0; i--) {
    const c = map[parts.slice(0, i).join("/")];
    if (c) return c;
  }
  return null;
}

/** The map after renaming `from` to `to`: its colours, and those under it, move along, unless the new name already has one. */
export function renameTagColours(map: Record<string, string>, from: string, to: string): Record<string, string> {
  const f = tagColourKey(from);
  const t = tagColourKey(to);
  if (!f || !t || f === t) return map;
  const out: Record<string, string> = {};
  const moved: Record<string, string> = {};
  for (const [k, c] of Object.entries(map)) {
    if (k === f || k.startsWith(`${f}/`)) moved[t + k.slice(f.length)] = c;
    else out[k] = c;
  }
  for (const [k, c] of Object.entries(moved)) out[k] ??= c;
  return out;
}

/** The map without `tag`'s colour and those under it. */
export function removeTagColours(map: Record<string, string>, tag: string): Record<string, string> {
  const f = tagColourKey(tag);
  return Object.fromEntries(Object.entries(map).filter(([k]) => k !== f && !k.startsWith(`${f}/`)));
}
