/**
 * The colours the owner gives their notes' tags. Tags start with none; a tag
 * given one shows in it on notes, in the Notes navigator and in Settings →
 * Tags, and a tag under it ("ai/openai" under "ai") takes it unless it has
 * its own.
 *
 * One `settings` row, key 'tag_colours', whose value is { sealed: <the map,
 * sealed with the data key> }: the map names tags, and tags are encrypted at
 * rest on notes, so their colours are too (docs: security/encryption). On a
 * copy that has never turned encryption on it's stored readable, like a
 * note's tags, and sealed with everything else once it does. Listed in
 * SEALED_SETTINGS so a key rotation reseals it. No migration: `settings`
 * already takes any key. Served by GET/PUT /api/settings.
 */
import { openStrict } from "./data-box";
import { AthenaInputError, qRaw, sealer } from "./db";
import { CONTEXT_COLOURS, type ContextColour } from "./todo-context";

export const TAG_COLOURS_KEY = "tag_colours";
export const TAG_COLOURS: readonly ContextColour[] = CONTEXT_COLOURS;
export const MAX_TAG_COLOURS = 1000;
const MAX_TAG = 100;

/** A tag (in lower case, its parts trimmed) → its colour. */
export type TagColours = Record<string, ContextColour>;

const isColour = (v: unknown): v is ContextColour => typeof v === "string" && (TAG_COLOURS as readonly string[]).includes(v);

/** "#AI / OpenAI " → "ai/openai": how a tag is keyed, whatever its case. */
export const tagKey = (tag: string): string =>
  tag
    .replace(/^#/, "")
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean)
    .join("/")
    .toLowerCase();

/** What's stored or sent, checked: known colours on tags of a sensible length, at most MAX_TAG_COLOURS. */
export function readTagColours(raw: unknown): TagColours {
  const out: TagColours = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [tag, colour] of Object.entries(raw)) {
    const key = tagKey(tag);
    if (!key || key.length > MAX_TAG || !isColour(colour)) continue;
    out[key] = colour;
    if (Object.keys(out).length >= MAX_TAG_COLOURS) break;
  }
  return out;
}

export async function loadTagColours(): Promise<TagColours> {
  const [row] = await qRaw<{ value: { sealed?: string } }>(`SELECT value FROM settings WHERE key = $1`, [TAG_COLOURS_KEY]);
  if (!row?.value?.sealed) return {};
  return readTagColours(JSON.parse(openStrict(row.value.sealed)));
}

/** Replace the whole map. Refuses anything that isn't a map of tags to known colours. */
export async function saveTagColours(raw: unknown): Promise<TagColours> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AthenaInputError("tag_colours: an object of tag → colour");
  for (const colour of Object.values(raw)) if (!isColour(colour)) throw new AthenaInputError(`tag_colours: each colour is one of ${TAG_COLOURS.join(", ")}`);
  if (Object.keys(raw).length > MAX_TAG_COLOURS) throw new AthenaInputError(`tag_colours: at most ${MAX_TAG_COLOURS} tags`);
  const map = readTagColours(raw);
  const s = await sealer();
  await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [
    TAG_COLOURS_KEY,
    JSON.stringify({ sealed: s.text(JSON.stringify(map)) }),
  ]);
  return map;
}
