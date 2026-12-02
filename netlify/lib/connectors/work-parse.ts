/**
 * What every work source's parser shares (sources/<id>/server.ts reads its own tools with these): JSON that fails
 * plainly, fields read defensively, and a reply's shape described by field names only. No model in between: each
 * source's parser takes a tool's text as callTool gave it and returns only the owner's own activity, as
 * lib/capabilities/work.ts defines it. Anything about another person is dropped by the parser, before it can reach
 * storage.
 *
 * Defensive by design: a field that's missing is left out, never guessed. A reply whose shape isn't one Athena knows
 * throws ShapeUnknown, so the run fails that account with a plain error rather than storing something wrong.
 */

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A key that reads as a field name ("total_count", "items"); anything else (a repo, a login) is only counted. */
const FIELD = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;

export function fieldList(o: Obj): string {
  const keys = Object.keys(o);
  const shown = keys.filter((k) => FIELD.test(k)).sort().slice(0, 15);
  const rest = keys.length - shown.length;
  if (!shown.length) return keys.length ? `${keys.length} unnamed fields` : "no fields";
  return shown.join(", ") + (rest > 0 ? ` and ${rest} more` : "");
}

function kindOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "a list";
  return isObj(v) ? "an object" : `a ${typeof v}`;
}

/**
 * What a reply looked like, by field names and kinds only, never a value: it
 * goes into the run's error, which the owner reads, and a log line. For
 * example "an object with fields: incomplete_results, items, total_count;
 * items is null".
 */
export function describeShape(body: unknown): string {
  if (Array.isArray(body)) {
    if (!body.length) return "an empty list";
    const first = body[0];
    return `a list of ${body.length}, the first ${isObj(first) ? `with fields: ${fieldList(first)}` : kindOf(first)}`;
  }
  if (!isObj(body)) return kindOf(body);
  const notes: string[] = [];
  for (const k of Object.keys(body).filter((k) => FIELD.test(k)).sort()) {
    const v = body[k];
    if (v === null) notes.push(`${k} is null`);
    else if (Array.isArray(v)) notes.push(`${k} is ${describeShape(v)}`);
    if (notes.length === 3) break;
  }
  return `an object with fields: ${fieldList(body)}${notes.length ? `; ${notes.join("; ")}` : ""}`;
}

/** A tool answered in a shape the sync doesn't know: the account fails with this, nothing is stored. */
export class ShapeUnknown extends Error {
  /** The reply's shape (describeShape), when there was a reply to describe. */
  readonly detail?: string;
  constructor(service: string, tool: string, detail?: string) {
    super(`${service} answered ${tool} in a way Athena doesn't recognise, so nothing was counted. Its server may have changed.${detail ? ` It sent ${detail}.` : ""}`);
    this.name = "ShapeUnknown";
    this.detail = detail;
  }
}
export const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
export const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
/** An ISO time, normalised; anything that isn't one is left out. */
export const time = (v: unknown): string | undefined => {
  const s = str(v);
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};
/** A name from "Name" or {name: "Name"}. */
export const nameOf = (v: unknown): string | undefined => str(v) ?? (isObj(v) ? str(v.name) ?? str(v.displayName) ?? str(v.key) : undefined);
/** An id from {id} beside a name, or a separate ...Id field. */
export const idOf = (o: Obj, field: string): string | undefined => str(o[`${field}Id`]) ?? (isObj(o[field]) ? str((o[field] as Obj).id) : undefined);

export function json(text: string, service: string, tool: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ShapeUnknown(service, tool, `text that isn't JSON (${text.length} characters)`);
  }
}

/** Drop undefined fields, so the stored value (and its comparison) is stable. */
export function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
