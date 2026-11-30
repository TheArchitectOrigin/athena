/**
 * The Notes navigator's numbers and its tag tree (components/notes-nav.ts):
 * how many notes a folder holds itself and with what's inside it, and tags
 * as a tree, where "ai/openai" sits under "ai" the way Obsidian nests them.
 *
 * Pure: notes and folders in, plain objects out.
 */

import { descendants, type NoteFolder } from "../../../lib/note-folder-rules";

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
  /** The whole tag: "ai/openai". */
  path: string;
  /** Its last part: "openai". */
  name: string;
  /** Notes with this tag or one under it. */
  count: number;
  children: TagNode[];
}

const collator = new Intl.Collator("en-GB", { numeric: true, sensitivity: "base" });

/** "ai/openai" → ["ai", "openai"]; spaces round each part trimmed, empty parts dropped. */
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
    list.sort((a, b) => (order === "count" ? b.count - a.count : 0) || collator.compare(a.name, b.name));
    for (const t of list) sort(t.children);
  };
  sort(roots);
  return roots;
}

/** Whether a note has this tag, or one under it ("ai" matches "ai/openai"). Case doesn't matter. */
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
 * ("ai" to "ml" makes "ai/openai" "ml/openai"). A tag the note already has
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
