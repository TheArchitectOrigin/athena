/**
 * The colours of the owner's tags (lib/tag-colours.ts on the server, through
 * GET/PUT /api/settings), the same on every device. Tags start with none.
 * A copy is kept in localStorage so notes and the navigator paint in colour
 * straight away; it's fetched once a session and after each change. Sample
 * mode keeps them on this device only.
 *
 * Keys are tags in lower case (lib/note-tree.ts tagColourKey); values are
 * the to-do context palette (lib/todo-context.ts), drawn from --ctx-* tokens.
 */

import { fetchSettings, isSampleMode, saveTagColoursSetting } from "./api";
import { colourFor, tagColourKey } from "../lib/note-tree";
import { CONTEXT_COLOURS, type ContextColour } from "../../../lib/todo-context";

export type TagColour = ContextColour;
export const TAG_COLOURS: readonly TagColour[] = CONTEXT_COLOURS;
export const TAG_COLOUR_NAMES: Record<TagColour, string> = { grey: "Grey", blue: "Blue", teal: "Teal", green: "Green", amber: "Amber", orange: "Orange", red: "Red", pink: "Pink", violet: "Violet" };

const KEY = "athena.tagColours";
const isColour = (v: unknown): v is TagColour => typeof v === "string" && (TAG_COLOURS as readonly string[]).includes(v);

function tidy(raw: unknown): Record<string, TagColour> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, c]) => tagColourKey(k) === k && k && isColour(c))) as Record<string, TagColour>;
}

let map: Record<string, TagColour> = (() => {
  try {
    return tidy(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
})();
const subs = new Set<() => void>();
let fetched: Promise<void> | null = null;

function keep(next: Record<string, TagColour>) {
  map = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // private window: kept until reload
  }
  for (const fn of subs) fn();
}

/** Every tag's own colour. */
export const tagColours = (): Record<string, TagColour> => map;

/** The colour a tag shows in: its own, or the nearest tag above it with one. */
export const tagColour = (tag: string): TagColour | null => colourFor(map, tag) as TagColour | null;

/** The colour set on this tag itself, not one it takes from above. */
export const ownTagColour = (tag: string): TagColour | null => map[tagColourKey(tag)] ?? null;

/** The CSS for something in a tag's colour: `--tag-hue`, or nothing when it has none. */
export const tagHueStyle = (tag: string): string | undefined => {
  const c = tagColour(tag);
  return c ? `--tag-hue: var(--ctx-${c})` : undefined;
};

/** Called on any change, here or fetched from another device. Fetches once a session. */
export function onTagColours(fn: () => void): () => void {
  subs.add(fn);
  if (!fetched && !isSampleMode()) {
    fetched = fetchSettings()
      .then((s) => {
        if (s.tag_colours) keep(tidy(s.tag_colours));
      })
      .catch(() => undefined);
  }
  return () => subs.delete(fn);
}

/** Replace the whole map (a rename, a removal, an Undo). Shows at once; put back if it doesn't save. */
export async function setTagColours(next: Record<string, TagColour>): Promise<void> {
  const before = map;
  keep(tidy(next));
  if (isSampleMode()) return;
  try {
    keep(tidy(await saveTagColoursSetting(map)));
  } catch (error) {
    keep(before);
    throw error;
  }
}

/** Give a tag its own colour, or none (null) so it takes the one above it, if any. */
export function setTagColour(tag: string, colour: TagColour | null): Promise<void> {
  const key = tagColourKey(tag);
  const next = { ...map };
  if (colour) next[key] = colour;
  else delete next[key];
  return setTagColours(next);
}
