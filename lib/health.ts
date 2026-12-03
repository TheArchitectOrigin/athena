/**
 * Health: one day's sleep, steps, activity, resting heart rate, workouts and
 * weight, from Apple Health (the iPhone Shortcut, POST /api/health/day) and
 * from health accounts (each source in sources/ that provides `health`: the
 * hourly check, or the runner's athena_health_day). docs:
 * security/encryption has the rules. The day's shape, its checks, the merge
 * across sources and the lists of sources are the health capability's
 * (lib/capabilities/health.ts); this file stores days and writes the line.
 *
 * Storage. Each (day, source) is one row in sensitive_blobs (domain
 * 'health', migration 0028 adds `day` and `source`): the figures as JSON,
 * sealed under the data key (lib/data-box.ts). The label is the day and the
 * source's name, never a figure. The database refuses a health day that
 * isn't sealed. A write without the key is refused, never stored readable.
 * Saving the same day and source again merges field by field (what's sent
 * replaces what was there, what isn't sent is kept), so repeats change
 * nothing.
 *
 * Charts. healthSeries() opens a range of days in the Function and returns
 * one value per day, merged across sources. Figures never go into the
 * metrics table, a note title, a log line or a run summary.
 *
 * The Life log. Each day note gets one line under a "Health" heading, at the
 * top: "7h 40m sleep · 9,200 steps · 5k run · 52 bpm resting", merged across
 * sources. Athena writes it whenever a source saves the day, and puts it
 * back whenever a Life log run saves the day (runner.ts), so a run never
 * writes or drops it. Ask leaves it out unless the question is about health
 * (withoutHealth, isHealthQuestion).
 */
import { provenanceFill, provenanceValues, type Provenance } from "./provenance";
import { touchDays } from "./day-touch";
import { dataKeyConfigured, DataKeyMissing, openStrict, sealText, currentKeyId, sealedKeyId } from "./data-box";
import { addDays, zonedToInstant, zonedToday } from "./dates";
import { getOwnerTimeZone, qRaw } from "./db";
import { healthLine, type HealthFigures } from "./health-line";
import {
  CAN_SEND,
  CHECKIN_HEALTH,
  CHOICES,
  HEALTH_ACCOUNT_NAMES,
  HEALTH_PROVIDERS,
  HEALTH_SOURCES,
  healthSourceOfProvider,
  HealthInputError,
  isHealthSource,
  MANUAL_HEALTH,
  mergeSave,
  mergeSources,
  providerOfHealthSource,
  readPrefs,
  SOURCE_NAMES,
  type HealthChoice,
  type HealthDay,
  type HealthPrefs,
  type HealthSource,
} from "./capabilities/health";
import { provenanceIn } from "./provenance-scope";

// ---------- The shape, the checks and the merge (lib/capabilities/health.ts) ----------

export {
  CAN_SEND,
  CHECKIN_HEALTH,
  CHOICES,
  DEFAULT_PREFS,
  HEALTH_SOURCES,
  HealthInputError,
  isHealthSource,
  LATE_CAFFEINE_HOUR,
  MANUAL_HEALTH,
  MAX_DAYS_BACK,
  MAX_WORKOUTS,
  mergeSave,
  mergeSources,
  readHealthDay,
  readHealthDayNoting,
  readPrefs,
  sameWorkout,
  SOURCE_NAMES,
  START_SLACK_MINUTES,
  STAGES_FIX,
} from "./capabilities/health";
export type { GivenPrefs, HealthChoice, HealthDay, HealthFigures, HealthPrefs, HealthSource, Workout } from "./capabilities/health";

// ---------- The line (lib/health-line.ts, shared with the app) ----------

export { caffeinePhrase, foodLine, litres, valenceMood, valenceWord } from "./health-line";
export { asleepMinutes, deepNote, healthLine, hoursMinutes, kilos, stagesLine, stagesWords, workoutKind, workoutLine, workoutPhrase } from "./health-line";

// ---------- In the day note ----------

export const HEALTH_HEADING = "## Health";

/**
 * A body without its Health section (the heading and everything up to the
 * next heading). `only` keeps a section whose line isn't a health line, so a
 * note of the owner's own with a "Health" heading is left alone.
 */
function stripSection(body: string, only?: (line: string | null) => boolean): string {
  const out: string[] = [];
  let inside = false;
  const lines = body.split("\n");
  for (const [i, l] of lines.entries()) {
    if (l.trim() === HEALTH_HEADING && (!only || only(lineIn(lines.slice(i).join("\n"))))) {
      inside = true;
      continue;
    }
    if (inside && /^#{1,6}\s/.test(l)) inside = false;
    if (!inside) out.push(l);
  }
  return out.join("\n").replace(/^\s*\n/, "").replace(/\n{3,}/g, "\n\n");
}

/** The line in a body's Health section, if it has one. */
export function lineIn(body: string): string | null {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => l.trim() === HEALTH_HEADING);
  if (at < 0) return null;
  const line = lines.slice(at + 1).find((l) => l.trim());
  return line && !/^#{1,6}\s/.test(line) ? line.trim() : null;
}

/** The body with `line` as its Health section, at the top; null takes the section out. Everything else is left as it was. */
export function withHealthLine(body: string, line: string | null): string {
  const rest = stripSection(body).trim();
  if (!line) return rest === body.trim() ? body : rest;
  const next = `${HEALTH_HEADING}\n${line}${rest ? `\n\n${rest}` : ""}`;
  return next.trim() === body.trim() ? body : next;
}

/** One health phrase, as healthLine writes them. */
const KIND = String.raw`(?:HIIT|[a-z]{2,24}(?: [a-z]{2,12})?)`;
const WORKOUT = String.raw`(?:“[^”\n]{1,60}” )?(?:[\d.,]+ ?(?:k|km|m) ${KIND}|\d+ min ${KIND}|\d+h(?: \d+m)? ${KIND})(?:, [\d,]+ m up)?`;
const SEGMENT = String.raw`(?:\d+h(?: \d+m)?|\d+m) sleep(?: \((?:\d+h(?: \d+m)?|\d+m) deep\))?|[\d,]+ steps?|\d+ bpm resting|\d{1,3}% recovery|(?:very poor|poor|compromised|OK|good|very good) recharge|\d+(?:\.\d)? kg|${WORKOUT}`;
const RUN = new RegExp(String.raw`(?:#+\s*)?(?:Health\s*[:\n]?\s*)?(?:${SEGMENT})(?:\s*·\s*(?:${SEGMENT}))+`, "g");
const LABELLED = new RegExp(String.raw`(?:#+\s*)?Health\s*[:\n]?\s*(?:${SEGMENT})`, "g");
const WHOLE = new RegExp(String.raw`^(?:${SEGMENT})(?: · (?:${SEGMENT}))*$`);

/** A line healthLine could have written. */
export const isHealthLine = (line: string | null): boolean => !!line && WHOLE.test(line.trim());

/**
 * Text for Ask, a collection's search or anything else that shouldn't carry
 * health: the Health section goes, and so does a health line inside a
 * flattened snippet ("Health 7h 40m sleep · 9,200 steps").
 */
export function withoutHealth(text: string): string {
  if (!text) return text;
  const stripped = text.includes(HEALTH_HEADING) ? stripSection(text, isHealthLine) : text;
  return stripped.replace(RUN, "").replace(LABELLED, "").replace(/^\s+/, "");
}

/** A question about the owner's health, sleep or exercise: Ask may then read the Health lines. */
export function isHealthQuestion(text: string): boolean {
  return HEALTH_QUESTION.test(text);
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
const HEALTH_QUESTION = new RegExp(
  String.raw`\b(food|ate|eat(s|en|ing)?|meals?|calories|kcal|protein|carbs?|diet\w*|coffees?|caffeine|espresso|tea|alcohol\w*|drink(s|ing)?|drank|booze|wine|beers?|water|hydrat\w*|meditat\w*|mindful\w*|breath\w*|state of mind|health(y)?|sleep(s|ing)?|slept|asleep|steps?|walk(s|ed|ing)?|run(s|ning)?|ran|jog\w*|workouts?|work(ed)? out|exercis\w*|gym|training|heart ?rate|bpm|resting|weigh(t|ed|s)?|kg|kilos?|fitness|active|activity|swim\w*|rides?|rode|cycl\w*|yoga|hiit|recovery|strain|${HEALTH_ACCOUNT_NAMES.map(escape).join("|")})\b`,
  "i",
);

// ---------- Storing ----------

interface Row {
  day: string;
  source: HealthSource;
  ciphertext: string;
}

const label = (date: string, source: HealthSource) => `Health · ${date} · ${SOURCE_NAMES[source]}`;

export interface SaveResult {
  date: string;
  source: HealthSource;
  /** First save for this day and source. */
  created: boolean;
  /** False when the same figures were sent again. */
  changed: boolean;
  /** What happened to the day note's line: written, unchanged, or skipped (the day was archived or deleted). */
  life_log: "written" | "unchanged" | "skipped";
}

/** Seal and save one source's day, then refresh that day's Life log line. The only way health figures are written. */
export async function saveHealthDay(
  day: HealthDay,
  /** provenance: which source and account it came from, and how (lib/provenance.ts). */
  opts: { now?: Date; tz?: string; lifeLogSource?: string; provenance?: Provenance | null } = {},
): Promise<SaveResult> {
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  const tz = opts.tz ?? (await getOwnerTimeZone());
  const [prev] = await qRaw<{ ciphertext: string }>(
    `SELECT ciphertext FROM sensitive_blobs WHERE domain = 'health' AND source = $1 AND day = $2::date`,
    [day.source, day.date],
  );
  const { date: _d, source: _s, ...incoming } = day;
  const before: HealthFigures | null = prev ? JSON.parse(openStrict(prev.ciphertext)) : null;
  const figures = before ? mergeSave(before, incoming) : incoming;
  const changed = !before || JSON.stringify(before) !== JSON.stringify(figures) || sealedKeyId(prev.ciphertext) !== currentKeyId();
  if (changed) {
    await qRaw(
      `INSERT INTO sensitive_blobs (domain, label, ciphertext, recorded_at, day, source, source_id, connector_id, via)
       VALUES ('health', $1, $2, $3::timestamptz, $4::date, $5, $6, $7, $8)
       ON CONFLICT (domain, source, day) WHERE day IS NOT NULL
       DO UPDATE SET ciphertext = EXCLUDED.ciphertext, label = EXCLUDED.label, recorded_at = EXCLUDED.recorded_at, ${provenanceFill("sensitive_blobs")}`,
      [label(day.date, day.source), sealText(JSON.stringify(figures)), zonedToInstant(day.date, "12:00", tz).toISOString(), day.date, day.source, ...provenanceValues(opts.provenance)],
    );
  }
  const life_log = await refreshLifeLog(day.date, day.source, { now: opts.now ?? new Date(), tz, source: opts.lifeLogSource });
  return { date: day.date, source: day.source, created: !before, changed, life_log };
}

/**
 * The day's check-in figures (CHECKIN_HEALTH), replaced whole: what a check-in no longer says is
 * gone. Nothing to say takes the row out. Unchanged figures write nothing.
 */
export async function setCheckinHealthDay(date: string, figures: Pick<HealthFigures, "energy" | "stress" | "mood_labels">, opts: { now?: Date; tz?: string } = {}): Promise<"saved" | "removed" | "unchanged"> {
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  const clean = Object.fromEntries(Object.entries(figures).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as HealthFigures;
  const before = await readSourceDay(date, CHECKIN_HEALTH);
  if (JSON.stringify(before ?? {}) === JSON.stringify(clean)) return "unchanged";
  const tz = opts.tz ?? (await getOwnerTimeZone());
  await qRaw(`DELETE FROM sensitive_blobs WHERE domain = 'health' AND source = $1 AND day = $2::date`, [CHECKIN_HEALTH, date]);
  if (Object.keys(clean).length) {
    await saveHealthDay({ ...clean, date, source: CHECKIN_HEALTH }, { now: opts.now, tz, provenance: provenanceIn("manual") });
    return "saved";
  }
  await refreshLifeLog(date, CHECKIN_HEALTH, { now: opts.now ?? new Date(), tz });
  return "removed";
}

/** One source's figures for a day as saved, or null (the Health page's form opens with what was typed in before). */
export async function readSourceDay(date: string, source: HealthSource): Promise<HealthFigures | null> {
  const [row] = await qRaw<{ ciphertext: string }>(`SELECT ciphertext FROM sensitive_blobs WHERE domain = 'health' AND source = $1 AND day = $2::date`, [source, date]);
  return row ? (JSON.parse(openStrict(row.ciphertext)) as HealthFigures) : null;
}

/**
 * What the owner typed in for a day, replaced whole: a figure left out of
 * the form is gone, not kept (unlike an app's resend, which merges).
 */
export async function replaceManualHealthDay(day: HealthDay, opts: { now?: Date; tz?: string } = {}): Promise<SaveResult> {
  if (day.source !== MANUAL_HEALTH) throw new HealthInputError("source: manual");
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  await qRaw(`DELETE FROM sensitive_blobs WHERE domain = 'health' AND source = $1 AND day = $2::date`, [MANUAL_HEALTH, day.date]);
  return saveHealthDay(day, { ...opts, provenance: provenanceIn("manual") });
}

/** Take out everything typed in for a day; the apps' figures show again. False when there was nothing. */
export async function clearManualHealthDay(date: string, opts: { now?: Date; tz?: string } = {}): Promise<boolean> {
  const gone = await qRaw<{ id: string }>(`DELETE FROM sensitive_blobs WHERE domain = 'health' AND source = $1 AND day = $2::date RETURNING id`, [MANUAL_HEALTH, date]);
  if (!gone.length) return false;
  await refreshLifeLog(date, MANUAL_HEALTH, { now: opts.now ?? new Date(), tz: opts.tz ?? (await getOwnerTimeZone()) });
  return true;
}

/** Every source's figures for each day in [from, to], opened. Days that won't open are left out and counted. */
export async function readHealthDays(from: string, to: string): Promise<{ days: Map<string, Array<HealthFigures & { source: HealthSource }>>; unreadable: number }> {
  const rows = await qRaw<Row>(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, source, ciphertext FROM sensitive_blobs
     WHERE domain = 'health' AND day BETWEEN $1::date AND $2::date ORDER BY day`,
    [from, to],
  );
  const days = new Map<string, Array<HealthFigures & { source: HealthSource }>>();
  let unreadable = 0;
  for (const r of rows) {
    try {
      const f = JSON.parse(openStrict(r.ciphertext)) as HealthFigures;
      days.set(r.day, [...(days.get(r.day) ?? []), { ...f, source: r.source }]);
    } catch {
      unreadable++;
    }
  }
  return { days, unreadable };
}

// ---------- The owner's choices ----------

const PREFS_KEY = "health_sources";

export async function loadHealthPrefs(): Promise<HealthPrefs> {
  const [row] = await qRaw<{ value: unknown }>(`SELECT value FROM settings WHERE key = $1`, [PREFS_KEY]);
  return readPrefs(row?.value);
}

/** Save the owner's choices, then rewrite the recent Life log lines so they read from the new sources. */
export async function saveHealthPrefs(raw: unknown, opts: { now?: Date; tz?: string; days?: number } = {}): Promise<HealthPrefs> {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(o)) {
    if (!(CHOICES as readonly string[]).includes(k)) throw new HealthInputError(`Unknown figure ${k}. Figures: ${CHOICES.join(", ")}`);
    if (!isHealthSource(v) || !CAN_SEND[k as HealthChoice].includes(v)) throw new HealthInputError(`${k}: one of ${CAN_SEND[k as HealthChoice].join(", ")}`);
  }
  const prefs = { ...(await loadHealthPrefs()), ...(o as Partial<HealthPrefs>) };
  await qRaw(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [PREFS_KEY, JSON.stringify(prefs)],
  );
  if (dataKeyConfigured()) {
    const tz = opts.tz ?? (await getOwnerTimeZone());
    const now = opts.now ?? new Date();
    const today = zonedToday(now, tz);
    const { days } = await readHealthDays(addDays(today, -(opts.days ?? 30)), today);
    for (const [date, sources] of days) await refreshLifeLog(date, sources[0].source, { now, tz, prefs });
  }
  return prefs;
}

/** Which sources Athena has heard from or can read: the owner picks among these. */
export async function connectedSources(): Promise<HealthSource[]> {
  const rows = await qRaw<{ source: string }>(
    `SELECT DISTINCT source FROM sensitive_blobs WHERE domain = 'health' AND day IS NOT NULL
     UNION SELECT DISTINCT provider FROM connectors WHERE provider = ANY($1::text[])`,
    [HEALTH_PROVIDERS],
  );
  const have = new Set(rows.map((r) => healthSourceOfProvider(r.source) ?? r.source));
  return HEALTH_SOURCES.filter((s) => have.has(s));
}

export const SERIES = ["sleep_minutes", "steps", "active_minutes", "resting_hr", "recovery", "recharge", "weight_kg", "workout_minutes", "kcal", "water_ml", "caffeine_mg", "caffeine_after_14_mg", "alcohol_drinks", "mindful_minutes", "mood_valence", "energy", "stress"] as const;
export type SeriesField = (typeof SERIES)[number];

/** One merged value per day that has one, oldest first: what a chart draws. workout_minutes is the day's workouts added up. */
export async function healthSeries(field: SeriesField, from: string, to: string): Promise<{ points: Array<{ day: string; value: number }>; unreadable: number }> {
  const [{ days, unreadable }, prefs] = await Promise.all([readHealthDays(from, to), loadHealthPrefs()]);
  const points: Array<{ day: string; value: number }> = [];
  for (const [day, sources] of days) {
    const m = mergeSources(sources, prefs);
    const value = field === "workout_minutes" ? (m.workouts?.length ? m.workouts.reduce((n, w) => n + w.minutes, 0) : undefined) : m[field];
    if (value !== undefined) points.push({ day, value });
  }
  return { points, unreadable };
}

/**
 * The line for one day from what's stored, or null with nothing stored.
 * `complete` is false when a source's figures wouldn't open (a deploy
 * without the key): then the note's own line is better kept than replaced.
 */
export async function lineFor(date: string, prefs?: HealthPrefs): Promise<{ line: string | null; complete: boolean }> {
  const [{ days, unreadable }, p] = await Promise.all([readHealthDays(date, date), prefs ?? loadHealthPrefs()]);
  return { line: healthLine(mergeSources(days.get(date) ?? [], p)), complete: unreadable === 0 };
}

/**
 * Every day in [from, to] with figures, merged, for the Health page: each
 * figure with the source it came from. Oldest first.
 */
export async function healthDays(from: string, to: string): Promise<{ days: Array<{ date: string } & HealthFigures>; prefs: HealthPrefs; unreadable: number }> {
  const [{ days, unreadable }, prefs] = await Promise.all([readHealthDays(from, to), loadHealthPrefs()]);
  return { days: [...days].map(([date, sources]) => ({ date, ...mergeSources(sources, prefs) })), prefs, unreadable };
}

/**
 * What a Life log run saves for a day, with the Health line put back (from
 * what's stored, merged across sources). A Health section the run wrote
 * itself is dropped: figures only come from athena_health_day.
 */
export async function keepHealthLine(previous: string, next: string, date: string): Promise<string> {
  const { line, complete } = await lineFor(date);
  return withHealthLine(next, complete ? line : (line ?? lineIn(previous)));
}

/**
 * Where a day note goes before any Life log exists: the plain "life-log"
 * source, the one a first Life log gets unless it's given a label. A Life
 * log under another source takes these days over (adoptHealthDays).
 */
export const HOLDER_SOURCE = "life-log";

/**
 * Which Life log a day's line goes into: the one given (a Life log run's
 * own), else the Life log that reads an account of this source, else the
 * oldest. With no Life log yet, HOLDER_SOURCE: the day note is made now and
 * the first Life log run over that day fills in around the line.
 */
async function lifeLogSource(source: HealthSource, given?: string): Promise<string> {
  if (given) return given;
  const [row] = await qRaw<{ source: string }>(
    `SELECT c.source FROM collections c
     WHERE c.recipe = 'life-log'
     ORDER BY EXISTS (SELECT 1 FROM connectors k WHERE k.id = ANY(c.connector_ids) AND k.provider = $1) DESC, c.created_at
     LIMIT 1`,
    [providerOfHealthSource(source)],
  );
  return row?.source ?? HOLDER_SOURCE;
}

/**
 * A Life log under its own source ("life-log-personal") taking over a day
 * note the health save made before any Life log existed, so the day stays
 * one note. Nothing happens when a Life log owns HOLDER_SOURCE itself.
 */
export async function adoptHealthDay(source: string, externalId: string): Promise<boolean> {
  if (source === HOLDER_SOURCE || !/^life-log-\d{4}-\d{2}-\d{2}$/.test(externalId)) return false;
  const moved = await qRaw<{ record_id: string }>(
    `UPDATE collected_items ci SET source = $1
     WHERE ci.source = $2 AND ci.kind = 'note' AND ci.external_id = $3
       AND NOT EXISTS (SELECT 1 FROM collections WHERE source = $2)
       AND NOT EXISTS (SELECT 1 FROM collected_items x WHERE x.source = $1 AND x.kind = 'note' AND x.external_id = $3)
     RETURNING ci.record_id`,
    [source, HOLDER_SOURCE, externalId],
  );
  if (!moved.length) return false;
  await qRaw(`UPDATE notes SET source = $2 WHERE id = $1 AND source = $3`, [moved[0].record_id, source, HOLDER_SOURCE]);
  return true;
}

/**
 * Days replace the Life log's day notes: a day's health is opened from its
 * sealed rows whenever the day is read (lib/days.ts), so nothing is written
 * into a note. The day is marked changed so devices pick it up.
 */
async function refreshLifeLog(date: string, _healthSource: HealthSource, ctx: { now: Date; tz: string; source?: string; prefs?: HealthPrefs }): Promise<SaveResult["life_log"]> {
  const { line, complete } = await lineFor(date, ctx.prefs);
  if (!complete) return "skipped";
  await touchDays([date]);
  return line ? "written" : "unchanged";
}

/**
 * After a key rotation: re-seal health days still under an old key. The
 * backfill re-seals every sensitive_blobs day row itself (lib/encryption.ts
 * ENCRYPTED); this does health alone. In id order with a cursor, so rows
 * that won't open are counted and passed, never in the way of the rest.
 */
export async function resealHealth(budgetMs = 5_000): Promise<{ resealed: number; failed: number }> {
  const kid = currentKeyId();
  const report = { resealed: 0, failed: 0 };
  if (!kid) return report;
  const started = Date.now();
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const rows = await qRaw<{ id: string; ciphertext: string }>(
      `SELECT id::text AS id, ciphertext FROM sensitive_blobs WHERE domain = 'health' AND day IS NOT NULL AND ciphertext NOT LIKE $1 AND id > $2::uuid ORDER BY id LIMIT 200`,
      [`enc:v1:${kid}:%`, after],
    );
    if (!rows.length) return report;
    for (const r of rows) {
      if (Date.now() - started > budgetMs) return report;
      try {
        const sealed = sealText(openStrict(r.ciphertext));
        await qRaw(`UPDATE sensitive_blobs SET ciphertext = $3 WHERE id = $1::uuid AND ciphertext = $2`, [r.id, r.ciphertext, sealed]);
        report.resealed++;
      } catch {
        report.failed++;
      }
    }
    after = rows[rows.length - 1].id;
  }
}
