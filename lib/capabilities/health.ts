/**
 * The health capability: one day's figures from one source (HealthDay), the checks every day passes before it's
 * sealed (readHealthDay), how days from several sources become one (mergeSources), and which sources can send each
 * figure. Pure: the app, the server and the contract kit (health.test-kit.ts) all read it. Storage, the Life log line
 * and the owner's saved choices are in lib/health.ts.
 *
 * Sources. A health account is a source whose manifest lists `health` under capabilities, with the figures it sends
 * (HealthCapability.metrics), and whose server module implements HealthImplementation (the hourly check calls its
 * `day`). A source with no account that lists `health` is a phone's: its days are sent to POST /api/health/day
 * (sources/apple-health/, the iPhone Shortcut). Two more aren't sources: figures typed in on the Health page, and
 * check-in answers. HEALTH_SOURCES, SOURCE_NAMES, CAN_SEND and DEFAULT_PREFS are worked out from those two and the
 * manifests, so a new health source is one folder in sources/.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import type { SourceManifest } from "../sources/types";
import { storageKeyOf } from "../sources/types";
import { addDays, isValidDate } from "../dates";
import { asleepMinutes, workoutKind, type HealthFigures, type Workout } from "../health-line";
import { looksLikeStages, readStages, StagesError, StagesWithoutTimes } from "../sleep-stages";

export type { HealthFigures, Workout } from "../health-line";

// ---------- Sources ----------

/** The figures the owner picks a source for in Settings → Health. Resting heart rate follows sleep; active minutes follow steps. */
export const CHOICES = ["sleep", "steps", "weight", "workouts", "nutrition", "mind"] as const;
export type HealthChoice = (typeof CHOICES)[number];
/** A source's storage key: sensitive_blobs.source for its days, and athena_health_day's `source`. */
export type HealthSource = string;

/** What a source's manifest says under capabilities.health. */
export interface HealthCapability {
  /**
   * The figures it sends, each with its place among the sources that send that figure: after the owner's choice,
   * lower is tried first, and the lowest is the choice until the owner makes one. Settings → Health offers the
   * source for these figures only.
   */
  metrics: Partial<Record<HealthChoice, number>>;
  /**
   * A line under a figure in Settings → Health: `chosen` while it's the owner's pick (in place of the figure's own
   * line), `alongside` while it's connected and another app is picked.
   */
  notes?: Partial<Record<HealthChoice, { chosen?: string; alongside?: string }>>;
  /**
   * The score it gives each night, on its own scale: `recovery` (0 to 100) or `recharge` (1 to 6). The Health page
   * shows one scale at a time, from the app that leads sleep.
   */
  nightScore?: "recovery" | "recharge";
}

export interface HealthSourceInfo {
  /** The storage key. */
  key: HealthSource;
  label: string;
  /**
   * account: connected in Settings → Accounts (a source in sources/, its mark under `mark`). phone: a source with no
   * account that a phone sends days to (the Apple Health Shortcut, set up in Settings → From your iPhone). athena:
   * typed in or a check-in, never a choice.
   */
  via: "account" | "phone" | "athena";
  /** The source id whose logo Settings → Health shows (accounts only). */
  mark?: string;
  health: HealthCapability;
}

/**
 * Figures the owner typed in on the Health page: for anyone without a
 * supported app or device, or to put right a day one got wrong. Never a
 * connector, so never a choice in Settings: what's typed in wins over every
 * app for the figures it has (mergeSources), and the apps fill the rest.
 */
export const MANUAL_HEALTH = "manual";
/**
 * The owner's answers in a morning or evening check-in (lib/checkins.ts): energy, stress and the
 * words for how they feel. Athena writes it whole from the day's check-ins; nothing else sends it.
 */
export const CHECKIN_HEALTH = "athena_checkin";

const TYPED_IN: HealthSourceInfo = { key: MANUAL_HEALTH, label: "Added by hand", via: "athena", health: { metrics: {} } };
const CHECKINS: HealthSourceInfo = { key: CHECKIN_HEALTH, label: "Check-ins", via: "athena", health: { metrics: {} } };

/** What's wrong with a manifest's capabilities.health, in words; empty when it's right. */
export function healthCapabilityProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.health: say which figures it sends, as { metrics: { sleep: 10 } }"];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (k !== "metrics" && k !== "notes" && k !== "nightScore") out.push(`capabilities.health: unknown field ${k}`);
  if (o.nightScore !== undefined && o.nightScore !== "recovery" && o.nightScore !== "recharge") out.push("capabilities.health.nightScore: recovery or recharge");
  const metrics = o.metrics && typeof o.metrics === "object" && !Array.isArray(o.metrics) ? (o.metrics as Record<string, unknown>) : null;
  if (!metrics || !Object.keys(metrics).length) out.push(`capabilities.health.metrics: list at least one of ${CHOICES.join(", ")}`);
  for (const [k, v] of Object.entries(metrics ?? {})) {
    if (!(CHOICES as readonly string[]).includes(k)) out.push(`capabilities.health.metrics: unknown figure ${k}. Figures: ${CHOICES.join(", ")}`);
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) out.push(`capabilities.health.metrics.${k}: its place in the order, a whole number of 1 or more`);
  }
  const notes = o.notes;
  if (notes !== undefined) {
    if (!notes || typeof notes !== "object" || Array.isArray(notes)) out.push("capabilities.health.notes: { figure: { chosen?, alongside? } }");
    else
      for (const [k, v] of Object.entries(notes as Record<string, unknown>)) {
        if (!metrics || !(k in metrics)) out.push(`capabilities.health.notes.${k}: a note for a figure it doesn't send`);
        const n = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
        if (!n || Object.entries(n).some(([w, t]) => (w !== "chosen" && w !== "alongside") || typeof t !== "string" || !t.trim())) out.push(`capabilities.health.notes.${k}: give chosen or alongside as text`);
      }
  }
  return out;
}

/** Every health source: a phone's (a manifest with no account), each account's (in directory order), then typed-in figures and check-ins. */
export function healthSourcesOf(manifests: ReadonlyArray<Pick<SourceManifest, "id" | "label" | "order" | "capabilities" | "account">>): HealthSourceInfo[] {
  const listed = manifests.filter((m) => m.capabilities.health).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const health = (m: (typeof listed)[number]) => m.capabilities.health as unknown as HealthCapability;
  const phone = listed.filter((m) => m.account === false).map((m): HealthSourceInfo => ({ key: storageKeyOf(m.id), label: m.label, via: "phone", health: health(m) }));
  const accounts = listed.filter((m) => m.account !== false).map((m): HealthSourceInfo => ({ key: storageKeyOf(m.id), label: m.label, via: "account", mark: m.id, health: health(m) }));
  return [...phone, ...accounts, TYPED_IN, CHECKINS];
}

export interface HealthLists {
  sources: HealthSourceInfo[];
  /** Storage keys, in the order a figure is looked for once the owner's choice and CAN_SEND have none. */
  keys: HealthSource[];
  names: Record<HealthSource, string>;
  /** The sources that can send each figure, in the order they're tried after the owner's choice. */
  canSend: Record<HealthChoice, HealthSource[]>;
  /** Each figure's source until the owner picks: the first that can send it. */
  defaults: HealthPrefs;
}

/** The lists Settings → Health and the merge read, from a set of sources. */
export function healthListsOf(sources: HealthSourceInfo[]): HealthLists {
  const keys = sources.map((s) => s.key);
  // A figure no source sends waits for the phone's (sources/apple-health/), the one a new owner most often has.
  const fallback = sources.find((s) => s.via === "phone")?.key ?? MANUAL_HEALTH;
  const rank = (s: HealthSourceInfo, c: HealthChoice) => s.health.metrics[c] ?? Infinity;
  const canSend = Object.fromEntries(
    CHOICES.map((c) => [
      c,
      sources
        .filter((s) => s.via !== "athena" && s.health.metrics[c] !== undefined)
        .sort((a, b) => rank(a, c) - rank(b, c) || keys.indexOf(a.key) - keys.indexOf(b.key))
        .map((s) => s.key),
    ]),
  ) as Record<HealthChoice, HealthSource[]>;
  return {
    sources,
    keys,
    names: Object.fromEntries(sources.map((s) => [s.key, s.label])),
    canSend,
    defaults: Object.fromEntries(CHOICES.map((c) => [c, canSend[c][0] ?? fallback])) as HealthPrefs,
  };
}

export const HEALTH = healthListsOf(healthSourcesOf(SOURCE_MANIFESTS));
export const HEALTH_SOURCES: readonly HealthSource[] = HEALTH.keys;
export const SOURCE_NAMES: Readonly<Record<HealthSource, string>> = HEALTH.names;
/** The sources that can send each figure, in the order they're tried after the owner's choice. */
export const CAN_SEND: Readonly<Record<HealthChoice, readonly HealthSource[]>> = HEALTH.canSend;
export const DEFAULT_PREFS: HealthPrefs = HEALTH.defaults;
/** What athena_health_day takes: the Shortcut and the health accounts. */
export const HEALTH_DAY_SOURCES: readonly HealthSource[] = HEALTH.sources.filter((s) => s.via !== "athena").map((s) => s.key);
/** The provider ids of health accounts (connectors.provider), which are their sources' ids. */
export const HEALTH_PROVIDERS: readonly string[] = HEALTH.sources.flatMap((s) => (s.mark ? [s.mark] : []));
/** An account's provider id as its health source's storage key ("google-fit" → "google_fit"), or undefined for any other account. */
export const healthSourceOfProvider = (provider: string): HealthSource | undefined => HEALTH.sources.find((s) => s.mark === provider)?.key;
/** A health source's provider id: the account it comes from, or the key itself for the Shortcut and the rest. */
export const providerOfHealthSource = (source: HealthSource): string => HEALTH.sources.find((s) => s.key === source)?.mark ?? source;
/** The health accounts' names, for telling a health question from any other ("how did I sleep, says Oura?"). */
export const HEALTH_ACCOUNT_NAMES: readonly string[] = HEALTH.sources.filter((s) => s.via === "account").map((s) => s.label);

/**
 * One figure's row in Settings → Health: the connected sources that can send it, in order, and which is picked.
 * The owner's pick when it's one of them, else the first.
 */
export function healthChoices(choice: HealthChoice, s: { can_send: Record<HealthChoice, readonly HealthSource[]>; connected: readonly HealthSource[]; prefs: HealthPrefs }): { choices: HealthSource[]; current: HealthSource | undefined } {
  const choices = s.can_send[choice].filter((src) => s.connected.includes(src));
  return { choices, current: choices.includes(s.prefs[choice]) ? s.prefs[choice] : choices[0] };
}

// ---------- The day ----------

export const isHealthSource = (s: unknown): s is HealthSource => typeof s === "string" && HEALTH_SOURCES.includes(s);

export interface HealthDay extends HealthFigures {
  /** YYYY-MM-DD in the owner's time zone. */
  date: string;
  source: HealthSource;
}

/** How far back a day may be: a year and a bit, so an account's history can be filled in. */
export const MAX_DAYS_BACK = 400;
export const MAX_WORKOUTS = 20;

/** A request a person or a collection got wrong: the message says what to fix. */
export class HealthInputError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "HealthInputError";
  }
}

const NUMERIC: Record<Exclude<keyof HealthFigures, "workouts" | "sleep_stages" | "caffeine_last" | "last_meal" | "mood_labels">, { min: number; max: number; places: number; what: string }> = {
  sleep_minutes: { min: 0, max: 1440, places: 0, what: "minutes asleep" },
  steps: { min: 0, max: 200_000, places: 0, what: "steps" },
  active_minutes: { min: 0, max: 1440, places: 0, what: "active minutes" },
  resting_hr: { min: 20, max: 250, places: 0, what: "beats per minute" },
  recovery: { min: 0, max: 100, places: 0, what: "percent" },
  recharge: { min: 1, max: 6, places: 0, what: "(1 very poor to 6 very good)" },
  weight_kg: { min: 20, max: 400, places: 1, what: "kilograms" },
  kcal: { min: 0, max: 20_000, places: 0, what: "kcal" },
  protein_g: { min: 0, max: 1000, places: 0, what: "grams" },
  carbs_g: { min: 0, max: 2000, places: 0, what: "grams" },
  fat_g: { min: 0, max: 1000, places: 0, what: "grams" },
  water_ml: { min: 0, max: 20_000, places: 0, what: "ml" },
  caffeine_mg: { min: 0, max: 3000, places: 0, what: "mg" },
  caffeine_after_14_mg: { min: 0, max: 3000, places: 0, what: "mg" },
  alcohol_drinks: { min: 0, max: 50, places: 1, what: "drinks" },
  mindful_minutes: { min: 0, max: 1440, places: 0, what: "minutes" },
  mood_valence: { min: -1, max: 1, places: 2, what: "(−1 very unpleasant to 1 very pleasant)" },
  energy: { min: 1, max: 5, places: 0, what: "(1 drained to 5 full of energy)" },
  stress: { min: 1, max: 5, places: 0, what: "(1 not at all to 5 very)" },
};
/** Times of day: one, or a list (each sample's Start Date), of which the latest counts. */
const TIMES = ["caffeine_last", "last_meal"] as const;
/** Sent beside caffeine_mg's samples, one time per sample: Athena works out caffeine_last and caffeine_after_14_mg. Not stored. */
const CAFFEINE_TIMES = "caffeine_times";
/** Hour from which caffeine counts as "after 2pm". */
export const LATE_CAFFEINE_HOUR = 14;
/**
 * Units a figure may come in, to its own unit: Health sends water in litres
 * or fl oz on some phones, energy in kJ, and a mindful session as a
 * duration. A figure with no unit is taken as already in its own.
 */
const UNITS: Partial<Record<keyof typeof NUMERIC, Record<string, number>>> = {
  water_ml: { ml: 1, l: 1000, cl: 10, "fl oz": 29.5735, floz: 29.5735, oz: 29.5735 },
  kcal: { kcal: 1, cal: 1, kj: 1 / 4.184 },
  mindful_minutes: { min: 1, mins: 1, m: 1, s: 1 / 60, sec: 1 / 60, h: 60, hr: 60 },
  protein_g: { g: 1 },
  carbs_g: { g: 1 },
  fat_g: { g: 1 },
  caffeine_mg: { mg: 1, g: 1000 },
  caffeine_after_14_mg: { mg: 1, g: 1000 },
};
/** The Shortcut's parallel lists, read with sleep_stages (lib/sleep-stages.ts). */
const STAGE_LISTS = ["sleep_durations", "sleep_starts", "sleep_ends"];
const FIELDS = ["date", "source", ...Object.keys(NUMERIC), "sleep_stages", ...STAGE_LISTS, "workouts", ...TIMES, CAFFEINE_TIMES, "mood_labels"];

/** What to change in the Shortcut when the night can't be read. */
export const STAGES_FIX = "In the Shortcut, send sleep_stages as the Stages text (Settings → From your iPhone → Health, step 3).";

/**
 * A number as Shortcuts or an API sends it: a number, or text like "9,200",
 * "52 bpm" or "7.5". Commas are thousands separators. Anything else is refused.
 */
function num(raw: unknown, name: string): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  let n: number;
  if (typeof raw === "number") n = raw;
  else if (typeof raw === "string") {
    const m = raw.trim().replace(/(\d),(?=\d{3}\b)/g, "$1").match(/^(-?\d+(?:\.\d+)?)\s*[a-z%]*$/i);
    if (!m) throw new HealthInputError(`${name}: send a number, not ${JSON.stringify(raw.slice(0, 40))}`);
    n = Number(m[1]);
  } else throw new HealthInputError(`${name}: send a number`);
  if (!Number.isFinite(n)) throw new HealthInputError(`${name}: send a number`);
  return n;
}

/**
 * How a figure sent as several samples (Find Health Samples without Group By,
 * so the Shortcut sends "12\n10\n104\n…") becomes one: counts are added up,
 * readings are averaged.
 */
const COMBINE: Record<keyof typeof NUMERIC, "sum" | "mean"> = {
  sleep_minutes: "sum",
  steps: "sum",
  active_minutes: "sum",
  resting_hr: "mean",
  recovery: "mean",
  recharge: "mean",
  weight_kg: "mean",
  kcal: "sum",
  protein_g: "sum",
  carbs_g: "sum",
  fat_g: "sum",
  water_ml: "sum",
  caffeine_mg: "sum",
  caffeine_after_14_mg: "sum",
  alcohol_drinks: "sum",
  mindful_minutes: "sum",
  mood_valence: "mean",
  energy: "mean",
  stress: "mean",
};

/** A number in one of the units a figure takes ("1.8 L", "600 s", "0:10:00"), in the figure's own unit. */
function measure(raw: unknown, name: keyof typeof NUMERIC): number | undefined {
  const units = UNITS[name];
  if (!units || typeof raw !== "string") return num(raw, name);
  const text = raw.trim().replace(/(\d),(?=\d{3}\b)/g, "$1");
  if (!text) return undefined;
  const clock = name === "mindful_minutes" ? text.match(/^(\d+):(\d{2})(?::(\d{2}))?$/) : null;
  if (clock) return clock[3] !== undefined ? Number(clock[1]) * 60 + Number(clock[2]) + Number(clock[3]) / 60 : Number(clock[1]) + Number(clock[2]) / 60;
  const m = text.match(/^(-?\d+(?:\.\d+)?)\s*([a-z][a-z .]*)?$/i);
  if (!m) return num(raw, name);
  const unit = (m[2] ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!unit) return Number(m[1]);
  const k = units[unit] ?? units[unit.replace(/s$/, "")];
  if (k === undefined) throw new HealthInputError(`${name}: ${JSON.stringify(raw.slice(0, 40))} isn't in a unit Athena knows (${Object.keys(units).join(", ")})`);
  return Number(m[1]) * k;
}

/** A field as a list: a JSON array, or text with one value per line. Null for a single value. */
const listOf = (raw: unknown): unknown[] | null => (Array.isArray(raw) ? raw : typeof raw === "string" && /[\r\n]/.test(raw.trim()) ? raw.split(/\r?\n/) : null);

/** A figure that may arrive as a list: a JSON array, or text with one value per line. */
function figure(raw: unknown, name: keyof typeof NUMERIC): number | undefined {
  const parts = listOf(raw);
  if (!parts) return measure(raw, name);
  const ns = parts.map((p) => measure(typeof p === "string" ? p.trim() : p, name)).filter((n): n is number => n !== undefined);
  if (!ns.length) return undefined;
  const total = ns.reduce((a, b) => a + b, 0);
  return COMBINE[name] === "sum" ? total : total / ns.length;
}

function inRange(n: number | undefined, name: string, r: { min: number; max: number; places: number; what: string }): number | undefined {
  if (n === undefined) return undefined;
  if (n < r.min || n > r.max) throw new HealthInputError(`${name}: ${n} is outside ${r.min} to ${r.max} ${r.what}`);
  const f = 10 ** r.places;
  return Math.round(n * f) / f;
}

const WORKOUT_FIELDS = ["type", "minutes", "distance_m", "kcal", "start", "name", "elevation_m", "route"];

/** "07:05", "7:05", "07:05:31" or an ISO time ("2026-11-06T07:05:00+00:00", read as written) → "07:05". */
function readStart(raw: unknown, at: string): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const m = typeof raw === "string" ? raw.trim().match(/(?:^|T|\s)(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/) : null;
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new HealthInputError(`${at}.start: a time like "07:05"`);
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

function readWorkouts(raw: unknown): Workout[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) throw new HealthInputError("workouts: send a list");
  if (raw.length > MAX_WORKOUTS) throw new HealthInputError(`workouts: at most ${MAX_WORKOUTS} a day`);
  return raw.map((w, i) => {
    const o = (w ?? {}) as Record<string, unknown>;
    const at = `workouts[${i}]`;
    for (const k of Object.keys(o)) if (!WORKOUT_FIELDS.includes(k)) throw new HealthInputError(`${at}: unknown field ${k}`);
    const type = typeof o.type === "string" ? o.type.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 60) : "";
    if (!type) throw new HealthInputError(`${at}: give its type, like "run"`);
    const minutes = inRange(num(o.minutes, `${at}.minutes`), `${at}.minutes`, { min: 1, max: 1440, places: 0, what: "minutes" });
    if (minutes === undefined) throw new HealthInputError(`${at}: give its minutes`);
    const distance = inRange(num(o.distance_m, `${at}.distance_m`), `${at}.distance_m`, { min: 0, max: 1_000_000, places: 0, what: "metres" });
    const kcal = inRange(num(o.kcal, `${at}.kcal`), `${at}.kcal`, { min: 0, max: 20_000, places: 0, what: "kcal" });
    const elevation = inRange(num(o.elevation_m, `${at}.elevation_m`), `${at}.elevation_m`, { min: 0, max: 20_000, places: 0, what: "metres" });
    const start = readStart(o.start, at);
    const name = typeof o.name === "string" ? o.name.replace(/[\u0000-\u001f\u007f“”"·]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (o.route !== undefined && o.route !== null && (typeof o.route !== "string" || o.route.length > 8000 || !/^[\x3f-\x7e]*$/.test(o.route))) throw new HealthInputError(`${at}.route: an encoded polyline`);
    const route = typeof o.route === "string" && o.route ? o.route : undefined;
    return {
      type,
      minutes,
      ...(distance ? { distance_m: distance } : {}),
      ...(kcal !== undefined ? { kcal } : {}),
      ...(start ? { start } : {}),
      ...(name ? { name } : {}),
      ...(elevation ? { elevation_m: elevation } : {}),
      ...(route ? { route } : {}),
    };
  });
}

/** What a day is checked against: the owner's today, and the source to assume when the day doesn't say. */
export interface HealthDayContext {
  today: string;
  source?: HealthSource;
  /** `source` is the account's own (the hourly check's): taken as it is, whatever the day says, even before the registry lists it. */
  account?: boolean;
}

/**
 * Check one day as the Shortcut or a collection sends it. `date` defaults to
 * yesterday in the owner's zone (what a morning Shortcut means); `source`
 * defaults to `defaults.source`. Unknown fields are refused, so a misspelt
 * one ("step") is caught rather than dropped.
 */
export function readHealthDay(raw: unknown, ctx: HealthDayContext): HealthDay {
  return readHealthDayNoting(raw, ctx).day;
}

/**
 * readHealthDay, plus what was left out and why. Stage names with no times
 * (an older Shortcut put the samples in sleep_minutes) can't make a night:
 * the rest of the day is still saved, and `skipped` says what to change.
 */
export function readHealthDayNoting(raw: unknown, ctx: HealthDayContext): { day: HealthDay; skipped: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HealthInputError("Send the day's figures as JSON");
  const o = raw as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!FIELDS.includes(k)) throw new HealthInputError(`Unknown field ${k}. Fields: ${FIELDS.join(", ")}`);
  const date = o.date === undefined || o.date === "" ? addDays(ctx.today, -1) : o.date;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidDate(date)) throw new HealthInputError("date: YYYY-MM-DD");
  if (date > ctx.today) throw new HealthInputError(`date: ${date} hasn't happened yet`);
  if (date < addDays(ctx.today, -MAX_DAYS_BACK)) throw new HealthInputError(`date: at most ${MAX_DAYS_BACK} days back`);
  const source = o.source === undefined || o.source === "" ? ctx.source : o.source;
  const known = isHealthSource(source) || (ctx.account === true && typeof source === "string" && source === ctx.source);
  if (!known || source === CHECKIN_HEALTH) throw new HealthInputError(`source: one of ${HEALTH_SOURCES.filter((s) => s !== CHECKIN_HEALTH).join(", ")}`);
  const day: HealthDay = { date, source: source as HealthSource };
  const skipped: string[] = [];
  // Stage samples in sleep_minutes (as an iPhone Shortcut sends them) are read as the breakdown.
  let stagesRaw = o.sleep_stages;
  let stagesField = "sleep_stages";
  if (looksLikeStages(o.sleep_minutes) && (stagesRaw === undefined || stagesRaw === null || stagesRaw === "")) {
    stagesRaw = o.sleep_minutes;
    stagesField = "sleep_minutes";
  }
  for (const [k, r] of Object.entries(NUMERIC) as Array<[keyof typeof NUMERIC, (typeof NUMERIC)[keyof typeof NUMERIC]]>) {
    if (k === "sleep_minutes" && stagesField === "sleep_minutes") continue;
    const v = inRange(figure(o[k], k), k, r);
    if (v !== undefined) day[k] = v;
  }
  const lists = STAGE_LISTS.some((k) => o[k] !== undefined && o[k] !== null && o[k] !== "");
  if ((stagesRaw === undefined || stagesRaw === null || stagesRaw === "") && lists) throw new HealthInputError(`sleep_stages: send the stage names (each sample's Value) with ${STAGE_LISTS.filter((k) => o[k] !== undefined).join(" and ")}`);
  if (stagesRaw !== undefined && stagesRaw !== null && stagesRaw !== "") {
    try {
      const stages = readStages(stagesRaw, { durations: o.sleep_durations ?? undefined, starts: o.sleep_starts ?? undefined, ends: o.sleep_ends ?? undefined }, stagesField);
      if (Object.keys(stages).length) {
        day.sleep_stages = stages;
        const asleep = asleepMinutes(stages);
        if (day.sleep_minutes === undefined && asleep !== undefined) day.sleep_minutes = asleep;
      }
    } catch (e) {
      if (e instanceof StagesWithoutTimes) skipped.push(`Sleep wasn't saved: Athena got the stage names but not their times. ${STAGES_FIX}`);
      else if (e instanceof StagesError) throw new HealthInputError(`${e.message} ${STAGES_FIX}`);
      else throw e;
    }
  }
  const workouts = readWorkouts(o.workouts);
  if (workouts) day.workouts = workouts;
  readFoodAndMind(o, day);
  if (!Object.keys(day).some((k) => k !== "date" && k !== "source")) {
    if (skipped.length) throw new HealthInputError(skipped[0]);
    throw new HealthInputError("Send at least one figure: sleep_minutes, sleep_stages, steps, active_minutes, resting_hr, recovery, recharge, workouts, weight_kg, kcal, water_ml, caffeine_mg, alcohol_drinks, mindful_minutes or mood_valence");
  }
  return { day, skipped };
}

/** The latest of one time or a list of them ("15:40", or each sample's Start Date, one per line). */
function latestTime(raw: unknown, name: string): string | undefined {
  const parts = listOf(raw) ?? [raw];
  const times = parts.map((p) => readStart(typeof p === "string" ? p.trim() : p, name)).filter((x): x is string => !!x);
  return times.sort().pop();
}

/**
 * The times of day, State of Mind's labels, and caffeine worked out from its
 * samples: with caffeine_times (one per caffeine_mg sample), the last cup's
 * time and what was taken from 14:00 on, unless they were sent themselves.
 */
function readFoodAndMind(o: Record<string, unknown>, day: HealthDay): void {
  for (const k of TIMES) {
    const t = latestTime(o[k], k);
    if (t) day[k] = t;
  }
  const times = o[CAFFEINE_TIMES];
  if (times !== undefined && times !== null && times !== "") {
    const mgs = listOf(o.caffeine_mg) ?? (o.caffeine_mg === undefined || o.caffeine_mg === "" ? [] : [o.caffeine_mg]);
    const at = listOf(times) ?? [times];
    if (mgs.length !== at.length) throw new HealthInputError(`${CAFFEINE_TIMES}: send one time per caffeine_mg sample (${at.length} ${at.length === 1 ? "time" : "times"} for ${mgs.length} ${mgs.length === 1 ? "sample" : "samples"})`);
    let late = 0;
    at.forEach((t, i) => {
      const hhmm = readStart(typeof t === "string" ? t.trim() : t, `${CAFFEINE_TIMES}[${i}]`);
      const mg = measure(typeof mgs[i] === "string" ? (mgs[i] as string).trim() : mgs[i], "caffeine_mg") ?? 0;
      if (hhmm && Number(hhmm.slice(0, 2)) >= LATE_CAFFEINE_HOUR) late += mg;
      if (hhmm && mg > 0 && day.caffeine_last === undefined) day.caffeine_last = hhmm;
      else if (hhmm && mg > 0 && hhmm > day.caffeine_last!) day.caffeine_last = hhmm;
    });
    if (day.caffeine_after_14_mg === undefined) day.caffeine_after_14_mg = inRange(late, "caffeine_after_14_mg", NUMERIC.caffeine_after_14_mg);
  }
  const labels = o.mood_labels;
  if (labels !== undefined && labels !== null && labels !== "") {
    const list = Array.isArray(labels) ? labels : typeof labels === "string" ? labels.split(/[\r\n,]+/) : null;
    if (!list || list.some((l) => typeof l !== "string")) throw new HealthInputError("mood_labels: send words, like \"Calm\" or \"Grateful\"");
    const clean = [...new Set((list as string[]).map((l) => l.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
    if (clean.length) day.mood_labels = clean;
  }
}

/** A source's day after a second save: what's sent replaces, what isn't is kept. */
export function mergeSave(before: HealthFigures, incoming: HealthFigures): HealthFigures {
  const out: HealthFigures = { ...before };
  for (const [k, v] of Object.entries(incoming)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

// ---------- Across sources ----------

/**
 * Which source the owner believes for each figure (Settings → Health). One
 * source per figure: two are never added together. When the chosen source
 * has nothing for a day (the ring was charging), the next one in FALLBACK
 * that has the figure is used. Resting heart rate follows sleep; active
 * minutes follow steps.
 */
export type HealthPrefs = Record<HealthChoice, HealthSource>;
/** The choice each figure follows. */
export const FIGURE_CHOICE: Record<keyof typeof NUMERIC, HealthChoice> = {
  sleep_minutes: "sleep",
  resting_hr: "sleep",
  recovery: "sleep",
  recharge: "sleep",
  steps: "steps",
  active_minutes: "steps",
  weight_kg: "weight",
  kcal: "nutrition",
  protein_g: "nutrition",
  carbs_g: "nutrition",
  fat_g: "nutrition",
  water_ml: "nutrition",
  caffeine_mg: "nutrition",
  caffeine_after_14_mg: "nutrition",
  alcohol_drinks: "nutrition",
  mindful_minutes: "mind",
  mood_valence: "mind",
  energy: "mind",
  stress: "mind",
};
/** What goes with a figure, from the same source: the last cup's time with the caffeine, the last meal with the kcal, the labels with the mood. */
const COMPANIONS: Partial<Record<keyof typeof NUMERIC, Array<"caffeine_last" | "last_meal" | "mood_labels">>> = { caffeine_mg: ["caffeine_last"], kcal: ["last_meal"], mood_valence: ["mood_labels"] };

/** Saved choices, checked: anything unknown falls back to the default. */
export function readPrefs(raw: unknown): HealthPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_PREFS };
  for (const c of CHOICES) {
    const v = o[c];
    if (isHealthSource(v) && CAN_SEND[c].includes(v)) out[c] = v;
  }
  return out;
}

/** Choices as an older caller or saved setting may have them: food and mind came later, and default when missing. */
export type GivenPrefs = Omit<HealthPrefs, "nutrition" | "mind"> & Partial<Pick<HealthPrefs, "nutrition" | "mind">>;

/** The order a figure is looked for in: what the owner typed in, their chosen app, the other apps that send it, then the rest. */
const order = (choice: HealthChoice, given: GivenPrefs): HealthSource[] => {
  const first = given[choice] ?? DEFAULT_PREFS[choice];
  return [...new Set<HealthSource>([MANUAL_HEALTH, first, ...CAN_SEND[choice], ...HEALTH_SOURCES])];
};

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** How far apart two starts may be and still be one workout. */
export const START_SLACK_MINUTES = 5;

/**
 * The same workout from two places: the same kind, and starting within
 * START_SLACK_MINUTES of each other. Without both start times: within 15%
 * (or 5 minutes) of each other's length.
 */
export function sameWorkout(a: Workout, b: Workout): boolean {
  if (workoutKind(a.type) !== workoutKind(b.type)) return false;
  if (a.start && b.start) return Math.abs(minutesOf(a.start) - minutesOf(b.start)) <= START_SLACK_MINUTES;
  return Math.abs(a.minutes - b.minutes) <= Math.max(5, 0.15 * Math.max(a.minutes, b.minutes));
}

/**
 * One day's figures from every source that sent some. Each figure comes from
 * one source (the owner's choice, else the next that has it). Workouts are
 * joined: one per workout, the chosen source's version first, with what it
 * lacks (Strava's name, climb and route, a start time) filled from its twin;
 * a workout only one source saw is kept.
 */
export function mergeSources(days: Array<HealthFigures & { source: HealthSource }>, prefs: GivenPrefs = DEFAULT_PREFS): HealthFigures {
  const out: HealthFigures = {};
  for (const k of Object.keys(NUMERIC) as Array<keyof typeof NUMERIC>) {
    for (const s of order(FIGURE_CHOICE[k], prefs)) {
      const d = days.find((x) => x.source === s);
      const v = d?.[k];
      if (v !== undefined) {
        out[k] = v;
        for (const c of COMPANIONS[k] ?? []) if (d![c] !== undefined) (out as Record<string, unknown>)[c] = Array.isArray(d![c]) ? [...(d![c] as string[])] : d![c];
        break;
      }
    }
  }
  // Words for how the owner feels can come without a mood score (a check-in's): the first source with some.
  if (out.mood_labels === undefined) {
    const d = order("mind", prefs).map((s) => days.find((x) => x.source === s)).find((x) => x?.mood_labels?.length);
    if (d) out.mood_labels = [...d.mood_labels!];
  }
  // The breakdown is the same night as sleep_minutes: from the same app, never mixed.
  for (const s of order("sleep", prefs)) {
    const d = days.find((x) => x.source === s);
    if (d?.sleep_minutes === undefined) continue;
    if (d.sleep_stages && Object.keys(d.sleep_stages).length) out.sleep_stages = { ...d.sleep_stages };
    break;
  }
  // Whoop's recovery score and Polar's recharge describe the same night: keep only the one from the app chosen first.
  if (out.recovery !== undefined && out.recharge !== undefined) {
    const first = order("sleep", prefs).find((s) => days.some((d) => d.source === s && (d.recovery !== undefined || d.recharge !== undefined)));
    if (days.find((d) => d.source === first)?.recovery !== undefined) delete out.recharge;
    else delete out.recovery;
  }
  const workouts: Workout[] = [];
  for (const s of order("workouts", prefs)) {
    const taken = new Set<Workout>();
    for (const w of days.find((d) => d.source === s)?.workouts ?? []) {
      const twin = workouts.find((x) => !taken.has(x) && sameWorkout(x, w));
      if (!twin) {
        const copy = { ...w };
        workouts.push(copy);
        taken.add(copy);
        continue;
      }
      taken.add(twin);
      for (const f of ["distance_m", "kcal", "start", "name", "elevation_m", "route"] as const) {
        if (twin[f] === undefined && w[f] !== undefined) (twin as unknown as Record<string, unknown>)[f] = w[f];
      }
    }
  }
  workouts.sort((a, b) => (a.start && b.start ? minutesOf(a.start) - minutesOf(b.start) : 0));
  if (workouts.length) out.workouts = workouts;
  return out;
}

// ---------- What a source implements (sources/<id>/server.ts) ----------

/** An open account, as a source's day() reads it: its own read tools, under the owner's "What Athena can read". */
export interface HealthAccount {
  call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError?: boolean }>;
}

/**
 * A health account's server half. The hourly check (netlify/lib/connectors/activity-recent.ts healthRecent) reads
 * the last few days with `day` and seals what checkHealthDay accepts; the evening Life log run is left the line.
 */
export interface HealthImplementation {
  /** The read tools `day` calls. The check reads only when the owner allows every one, and the evening run doesn't get them. */
  tools: string[];
  /** The account's other listings: also kept from the evening run, which would only read the same figures again. */
  withhold: string[];
  /**
   * One local day (YYYY-MM-DD in the owner's zone), in HealthDay's shape: only the figures the source has, in the
   * contract's units (minutes, metres, kg, kcal, ml). Nothing for the day: null or no figures. A read that fails
   * throws; it never returns an empty day.
   */
  day(account: HealthAccount, date: string): Promise<unknown>;
  /** Days the source says changed late (a watch that synced days after), to read as well. Within the last 28 days. */
  lateDays?(account: HealthAccount, ctx: { today: string; allowed: ReadonlySet<string> }): Promise<string[]>;
}

/** `day` for an adapter with a day_summary tool that answers in HealthDay's shape (all five accounts today). */
export async function daySummary(account: HealthAccount, date: string): Promise<unknown> {
  const r = await account.call("day_summary", { date });
  if (r.isError) throw new Error(r.text.slice(0, 300));
  return JSON.parse(r.text) as unknown;
}

/** The days lateDays may add: real dates, from 28 days back to today. */
export const LATE_DAYS_BACK = 28;

/**
 * What a source's day() gave, as the HealthDay Athena seals, or null when it has no figures (nothing worn, nothing
 * logged) or won't read. The source is the account's, whatever the answer says.
 */
export function checkHealthDay(raw: unknown, source: HealthSource, today: string): HealthDay | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  try {
    const day = readHealthDay({ ...(raw as Record<string, unknown>), source }, { today, source, account: true });
    const { date: _d, source: _s, workouts, ...rest } = day;
    return Object.keys(rest).length || workouts?.length ? day : null;
  } catch (error) {
    if (error instanceof HealthInputError) return null;
    throw error;
  }
}

/** Which Settings → Health choice a figure in a day belongs to: every figure a source sends must be under a metric its manifest lists. */
export function choiceOfFigure(field: string): HealthChoice | undefined {
  if (field === "workouts") return "workouts";
  if (field === "sleep_stages") return "sleep";
  if (field === "caffeine_last" || field === "last_meal") return "nutrition";
  if (field === "mood_labels") return "mind";
  return (FIGURE_CHOICE as Record<string, HealthChoice>)[field];
}
