/**
 * File imports: a source's file connection (`via: "import"`). The owner exports a file from another app; Athena reads
 * it on the device and sends only what it keeps, in batches of whole days, to one route, `/api/import/:source`
 * (netlify/lib/days/import-route.ts). An import feeds the same capabilities as an account and writes through the same
 * code: `plays` and `habits` as Day entries, `library` into Watch & read.
 *
 * A source with an import has:
 *  - `importer` in its manifest (ImporterMeta): what files it takes, and its card in "Add an account" when it has no
 *    account of its own;
 *  - sources/<id>/importer.ts (Importer): pure, shared by the app and the server. `sniff` tells a file apart, `parse`
 *    reads it on the device in the owner's time zone, `read` checks what the device sent, `emit` turns a day into
 *    records for each capability;
 *  - its server module's `importer` (netlify/lib/days/importer.ts): the target, and any write beyond the default.
 *
 * Every write is safe to repeat: the same file again adds nothing.
 */
import type { ConnectorCategory } from "../connector-presets";
import type { EntryInput } from "../day-types";
import type { WatchReadInput } from "./library";
import { isValidDate } from "../dates";

/** What a file import takes and where its card sits. Data only, in the manifest. */
export interface ImporterMeta {
  /**
   * The import's stable id: `import.file-<format>` keeps its last import, and its mark and memo on the device use it.
   * Never renamed once shipped.
   */
  format: string;
  /** "account": the import runs against one of the source's accounts (Netflix, Goodreads, YouTube) and is opened from it. */
  attach?: "account";
  accepts: { ext: string[]; mime?: string[]; zipPaths?: string[] };
  /** Its card in "Add an account" and its row in "From files". A source with an account opens its import from the account. */
  card?: {
    name: string;
    tagline: string;
    /** Searchable words beyond the name and tagline. */
    aliases: string;
    /** For "1,204 habits" on its row: [one, many]. */
    unit: [string, string];
    /** Its place among the cards. */
    order: number;
    /** The directory group, when it isn't the source's category. */
    home?: ConnectorCategory;
    /** Sample mode's "Imports to try" line, when the import has a sample file. */
    sample?: string;
  };
}

/** One file as the device read it. */
export interface NamedText {
  name: string;
  text: string;
}

/** Where and when a file is read: the owner's time zone (from the server), so a day is the day it was in Athena. */
export interface ImportContext {
  tz: string;
  /** YYYY-MM-DD in `tz`: later days are left out. */
  today: string;
  locale?: string;
}

/** A day's worth of a file. */
export interface ImportDay {
  day: string;
}

/** What one day of a file adds, per capability. */
export interface ImportRecords {
  /** `plays` and `habits`: Day entries. */
  entries?: EntryInput[];
  /** `library`: films, shows and books for Watch & read. */
  library?: WatchReadInput[];
  /** The day's mood (1 to 5) and journal text: a mood only where the owner has none, notes once under the source's heading. */
  mood?: { mood?: 1 | 2 | 3 | 4 | 5; journal?: string };
  /** Health figures that aren't a health source's (Bearable's symptoms and energy), sealed with the day's health. */
  health?: Record<string, unknown>;
}

/** What a device-side parse found: the days, how many things they add, and anything left out, said plainly. */
export interface ImportParse<D extends ImportDay = ImportDay> {
  days: D[];
  items: number;
}

export interface Importer<D extends ImportDay = ImportDay> {
  /** The source's id (its folder). */
  source: string;
  /** How sure this is that a file is one of its own, 0 to 1, from its name and first few thousand characters. */
  sniff(name: string, head: string): number;
  /** Read the files on the device. */
  parse(files: NamedText[], o: ImportContext): Promise<ImportParse<D>>;
  /** The server's check of what the device sent: whole days, real dates, sensible sizes. Throws ImportInputError. */
  read(raw: unknown): D[];
  /** A day as records for each capability. */
  emit(day: D): ImportRecords;
}

/** What the device sent doesn't fit: the route answers 400 with the message. */
export class ImportInputError extends Error {
  readonly status = 400;
}

/** Per request: whole days, at most this many, and this many items in them. */
export const MAX_DAYS = 120;
export const MAX_ITEMS = 600;


/** The request's days, checked: whole days, real dates, sensible sizes; `item` reads each day's own part and says how many items it holds. */
export function readDays<D extends ImportDay>(raw: unknown, item: (o: Record<string, unknown>, day: string) => { d: D; n: number }, limits = { days: MAX_DAYS, items: MAX_ITEMS }): D[] {
  if (!Array.isArray(raw) || !raw.length) throw new ImportInputError("days: send at least one day");
  if (raw.length > limits.days) throw new ImportInputError(`days: at most ${limits.days} per request`);
  const seen = new Set<string>();
  let total = 0;
  return raw.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const day = o.day;
    if (typeof day !== "string" || !isValidDate(day)) throw new ImportInputError("days: each needs a day (YYYY-MM-DD)");
    if (seen.has(day)) throw new ImportInputError(`days: ${day} is in this request twice`);
    seen.add(day);
    const { d, n } = item(o, day);
    total += n;
    if (total > limits.items) throw new ImportInputError(`days: at most ${limits.items} items per request`);
    return d;
  });
}

/** Text from the device: control characters gone, " · " kept for Days' own separator, one line, at most `max`. */
export const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s*·\s*/g, " - ").replace(/\s+/g, " ").trim().slice(0, max) : "";
/** A whole number in range, or undefined. */
export const whole = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : undefined);

/** The files an importer takes, for a file picker's `accept`. */
export const acceptOf = (m: ImporterMeta) => [...m.accepts.ext.map((e) => `.${e}`), ...(m.accepts.mime ?? [])].join(",");

/** Which importer a file is for: the one that's surest, at least half sure. */
export function sniffAll<I extends Pick<Importer, "source" | "sniff">>(importers: readonly I[], name: string, head: string): I | undefined {
  let best: I | undefined;
  let score = 0.5;
  for (const i of importers) {
    const s = i.sniff(name, head);
    if (s >= score) [best, score] = [i, s];
  }
  return best;
}

/** A day's mood (1 to 5) and journal text as the device sent them, checked. */
export function readMood(o: Record<string, unknown>, day: string, maxJournal = 4000): { mood?: 1 | 2 | 3 | 4 | 5; journal?: string } {
  const out: { mood?: 1 | 2 | 3 | 4 | 5; journal?: string } = {};
  if (o.mood !== undefined) {
    const m = whole(o.mood, 1, 5);
    if (m === undefined || m !== o.mood) throw new ImportInputError(`days: ${day}: mood is 1 to 5`);
    out.mood = m as 1 | 2 | 3 | 4 | 5;
  }
  if (o.journal !== undefined) {
    if (typeof o.journal !== "string") throw new ImportInputError(`days: ${day}: journal is text`);
    const j = o.journal.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, maxJournal);
    if (j) out.journal = j;
  }
  return out;
}

