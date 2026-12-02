/**
 * Source settings and services, the server half (the pure half is lib/source-settings.ts).
 *
 * Settings: what a source's manifest asks the owner for, kept in one `settings` row per source (key
 * `source:<storage key>`):
 *
 *   { values: { voice: "…" }, secrets: { api_key: "<sealed>" }, state: { … } }
 *
 * Secrets are sealed with lib/secret-box.ts under CONNECTOR_ENCRYPTION_KEY, as sign-ins are, for their row and field,
 * and only opened here, for a call to the source. The app is told whether each is set, never what it is. `state` is the
 * source's own (when the key was checked, whether it was refused, a label for a value), written through `note()`.
 *
 * Services: which source does each one, in the `services` row ({ "voice.listen": { use, backup } }). useService()
 * hands the drivers the sources to try, in order, each with its settings opened.
 *
 * Routes, behind the same bearer token as the rest of /api/*:
 *   GET    /api/sources/:id/settings                 what's set (never a secret); ?fresh=1 adds what the source reads live
 *   PUT    /api/sources/:id/settings                 { values?, secrets? } check with the source, then store
 *   DELETE /api/sources/:id/settings                 forget them
 *   GET    /api/sources/:id/settings/options/:field  a select's choices from the source (a voice list)
 *   GET    /api/services                             each service, the sources that can do it and which is in use
 *   PUT    /api/services                             { service, use?, backup? } pick one
 */
import { AthenaInputError, qRaw } from "../../lib/db";
import { needsReseal, open, seal, secretBoxConfigured } from "../../lib/secret-box";
import { loadSecretFormat } from "../../lib/secret-format";
import {
  checkSettingValue,
  choiceProblem,
  isServiceId,
  providersOf,
  resolveService,
  SERVICE_IDS,
  settingDefault,
  settingsComplete,
  settingsRow,
  settingsSecretContext,
  servicesView,
  type ServiceView,
  type ServiceChoice,
  type ServiceChoices,
  type ServiceId,
  type SettingValue,
} from "../../lib/source-settings";
import { storageKeyOf, type SourceManifest, type SourceSetting } from "../../lib/sources/types";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf, type CapabilityImplementations, type SourceServer } from "./sources";

/** One of a select's choices, from the source. */
export interface SettingOption {
  value: string;
  label: string;
  /** A few words under it: "British · Warm". */
  detail?: string;
  /** A heading it sits under: "Your voices". */
  group?: string;
  /** A short sample to hear before choosing. */
  preview?: string | null;
}

/** A source's settings, opened, for its own server half. Secrets are in `values` too, in plain text: never send this to the app. */
export interface OpenSettings {
  id: string;
  values: Record<string, SettingValue | undefined>;
  state: Record<string, unknown>;
  /** Merge into the source's state (a key refused, working again). */
  note(patch: Record<string, unknown>): Promise<void>;
}

/** What a source's server half does with its settings. */
export interface SettingsServer {
  /** A select's choices, for a field whose options are "server". */
  options?: Record<string, (s: OpenSettings) => Promise<SettingOption[]>>;
  /**
   * Check what's about to be saved (a key against the service) and fill in what follows from it (a first voice).
   * Throw an error with a `status` to refuse it; its message is shown as it is.
   */
  check?(next: OpenSettings, changed: ReadonlySet<string>): Promise<{ values?: Record<string, SettingValue>; state?: Record<string, unknown> } | void>;
  /** What the page shows read fresh (this month's credits). */
  status?(s: OpenSettings): Promise<Record<string, unknown>>;
  /** Where a secret was sealed before it moved here, by field: opened with it once, then sealed again for its field. */
  legacy?: Record<string, string>;
}

/** A field's value by its kind. */
type FieldValue<F> = F extends { kind: "toggle" } ? boolean : F extends { kind: "number" } ? number : string;
/** A manifest's settings as a typed record: what readSourceSettings() gives. Unset fields are undefined. */
export type ValuesOf<M> = M extends { settings: readonly SourceSetting[] } ? { [F in M["settings"][number] as F["id"]]: FieldValue<F> | undefined } : Record<string, never>;

interface Stored {
  values?: Record<string, SettingValue>;
  secrets?: Record<string, string>;
  state?: Record<string, unknown>;
}

const SERVICES_ROW = "services";

const manifestOf = (id: string): SourceManifest | undefined => SOURCE_MANIFESTS.find((m) => m.id === id);
const serverOf = (id: string): SourceServer | undefined => SOURCE_SERVERS.find((s) => s.id === id);

// ---------- storage ----------

async function loadRows(ms: readonly SourceManifest[]): Promise<Map<string, Stored>> {
  const keys = ms.filter((m) => m.settings?.length).map((m) => settingsRow(storageKeyOf(m.id)));
  if (!keys.length) return new Map();
  const rows = await qRaw<{ key: string; value: Stored | null }>(`SELECT key, value FROM settings WHERE key = ANY($1)`, [keys]);
  return new Map(rows.filter((r) => r.value && typeof r.value === "object").map((r) => [r.key, r.value!]));
}

async function store(m: SourceManifest, value: Stored): Promise<void> {
  await qRaw(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [settingsRow(storageKeyOf(m.id)), JSON.stringify(value)],
  );
}

/** Merge into a source's state, keeping everything else as it is now. */
async function noteState(m: SourceManifest, patch: Record<string, unknown>): Promise<void> {
  await qRaw(`UPDATE settings SET value = jsonb_set(value, '{state}', coalesce(value->'state', '{}'::jsonb) || $2::jsonb), updated_at = now() WHERE key = $1`, [
    settingsRow(storageKeyOf(m.id)),
    JSON.stringify(patch),
  ]);
}

/** The ids of fields with a value (a secret counts once it's stored, opened or not). */
const setFields = (m: SourceManifest, s: Stored | undefined): Set<string> =>
  new Set((m.settings ?? []).filter((f) => (f.kind === "secret" ? typeof s?.secrets?.[f.id] === "string" : s?.values?.[f.id] !== undefined)).map((f) => f.id));

/** Open a stored secret; a legacy one is sealed again for its field, unless it changed meanwhile. */
async function openSecret(m: SourceManifest, field: string, sealed: string): Promise<string | null> {
  const key = storageKeyOf(m.id);
  const context = settingsSecretContext(key, field);
  const legacy = serverOf(m.id)?.settings?.legacy?.[field];
  let plain: string;
  let reseal = needsReseal(sealed);
  try {
    plain = open(sealed, context);
  } catch (error) {
    if (!legacy) {
      console.error(`Athena: ${m.label}'s ${field} can't be opened with the current CONNECTOR_ENCRYPTION_KEY`, error instanceof Error ? error.name : "");
      return null;
    }
    try {
      plain = open(sealed, legacy);
      reseal = true;
    } catch {
      console.error(`Athena: ${m.label}'s ${field} can't be opened with the current CONNECTOR_ENCRYPTION_KEY`);
      return null;
    }
  }
  if (reseal && secretBoxConfigured()) {
    await qRaw(`UPDATE settings SET value = jsonb_set(value, $2::text[], to_jsonb($3::text)) WHERE key = $1 AND value #>> $2::text[] = $4`, [
      settingsRow(key),
      ["secrets", field],
      seal(plain, context),
      sealed,
    ]).catch(() => undefined);
  }
  return plain;
}

/** A source's settings opened, with defaults filled in. */
async function openStored(m: SourceManifest, s: Stored | undefined): Promise<OpenSettings> {
  await loadSecretFormat();
  const values: Record<string, SettingValue | undefined> = {};
  for (const f of m.settings ?? []) {
    if (f.kind === "secret") {
      const sealed = s?.secrets?.[f.id];
      values[f.id] = typeof sealed === "string" ? ((await openSecret(m, f.id, sealed)) ?? undefined) : undefined;
    } else values[f.id] = s?.values?.[f.id] ?? settingDefault(f) ?? undefined;
  }
  const state = { ...(s?.state ?? {}) };
  return {
    id: m.id,
    values,
    state,
    note: async (patch) => {
      Object.assign(state, patch);
      await noteState(m, patch);
    },
  };
}

/**
 * A source's settings, typed by its manifest, for any server code: null when nothing is set. Secrets come back opened.
 *
 *   const s = await readSourceSettings(manifest); s?.values.api_key  // string | undefined
 */
export async function readSourceSettings<const M extends SourceManifest>(m: M): Promise<{ values: ValuesOf<M>; state: Record<string, unknown>; ready: boolean } | null> {
  const s = (await loadRows([m])).get(settingsRow(storageKeyOf(m.id)));
  if (!s) return null;
  const opened = await openStored(m, s);
  return { values: opened.values as ValuesOf<M>, state: opened.state, ready: settingsComplete(m.settings, setFields(m, s)) };
}

/**
 * Several sources' settings opened at once, with whether each has everything it asks for (this deploy's reach aside).
 * A source with nothing saved gets its defaults. For a capability's driver that tries sources itself (AI models).
 */
export async function openSourceSettings(ms: readonly SourceManifest[]): Promise<Map<string, { settings: OpenSettings; complete: boolean }>> {
  const rows = await loadRows(ms);
  const out = new Map<string, { settings: OpenSettings; complete: boolean }>();
  for (const m of ms) {
    const s = rows.get(settingsRow(storageKeyOf(m.id)));
    out.set(m.id, { settings: await openStored(m, s), complete: settingsComplete(m.settings, setFields(m, s)) });
  }
  return out;
}

/** Whether each source is ready to use: everything it asks for is set, and this deploy can reach it. */
async function readiness(ms: readonly SourceManifest[]): Promise<{ ready: Set<string>; rows: Map<string, Stored> }> {
  const rows = await loadRows(ms);
  const ready = new Set<string>();
  for (const m of ms) {
    const server = serverOf(m.id);
    const ok = settingsComplete(m.settings, setFields(m, rows.get(settingsRow(storageKeyOf(m.id))))) && (server?.available?.() ?? true);
    if (ok) ready.add(m.id);
  }
  return { ready, rows };
}

// ---------- services ----------

async function loadChoices(): Promise<ServiceChoices> {
  const [row] = await qRaw<{ value: ServiceChoices | null }>(`SELECT value FROM settings WHERE key = $1`, [SERVICES_ROW]);
  return row?.value && typeof row.value === "object" ? row.value : {};
}

/**
 * The sources to try for a service, in order (the one in use, then its backup), each with its implementation and
 * settings. `fallback`: when the settings can't be read at all (no database), the sources that need nothing set, the
 * built-in one first, rather than an error.
 */
export async function useService<K extends ServiceId & keyof CapabilityImplementations>(
  service: K,
  opts: { need?: (m: SourceManifest, impl: CapabilityImplementations[K]) => boolean; only?: string; fallback?: boolean } = {},
): Promise<Array<{ manifest: SourceManifest; impl: CapabilityImplementations[K]; settings: OpenSettings }>> {
  const offered = providersOf(SOURCE_MANIFESTS, service).filter((m) => (opts.only ? m.id === opts.only : true));
  const withImpl = offered.flatMap((m) => {
    const impl = capabilityOf(serverOf(m.id), service);
    return impl && (!opts.need || opts.need(m, impl)) ? [{ m, impl }] : [];
  });
  let ready: Set<string>;
  let rows: Map<string, Stored>;
  let choices: ServiceChoices;
  try {
    [{ ready, rows }, choices] = await Promise.all([readiness(withImpl.map((x) => x.m)), loadChoices()]);
  } catch (error) {
    if (!opts.fallback) throw error;
    ready = new Set(withImpl.filter((x) => settingsComplete(x.m.settings, new Set()) && (serverOf(x.m.id)?.available?.() ?? true)).map((x) => x.m.id));
    rows = new Map();
    choices = {};
  }
  const r = opts.only ? { use: ready.has(opts.only) ? opts.only : null, backup: null } : resolveService(withImpl.map((x) => x.m), service, ready, choices[service]);
  const out = [];
  for (const id of [r.use, r.backup]) {
    const x = id ? withImpl.find((w) => w.m.id === id) : undefined;
    if (x) out.push({ manifest: x.m, impl: x.impl, settings: await openStored(x.m, rows.get(settingsRow(storageKeyOf(x.m.id)))) });
  }
  return out;
}

/** What Services shows: each service, who can do it, whether each is ready, and what runs. */
export async function servicesState(): Promise<{ services: ServiceView[] }> {
  const all = [...new Set(SERVICE_IDS.flatMap((id) => providersOf(SOURCE_MANIFESTS, id)))];
  const [{ ready, rows }, choices] = await Promise.all([readiness(all), loadChoices()]);
  return {
    services: servicesView(SOURCE_MANIFESTS, ready, choices, {
      implemented: (m, id) => !!capabilityOf(serverOf(m.id), id as keyof CapabilityImplementations),
      problem: (id) => {
        const p = rows.get(settingsRow(storageKeyOf(id)))?.state?.problem;
        return typeof p === "string" ? p : null;
      },
    }),
  };
}

/** Merge into the owner's choice for a service: picking the source keeps the backup, and the other way round. */
async function saveChoice(service: ServiceId, choice: ServiceChoice): Promise<void> {
  await qRaw(
    `INSERT INTO settings (key, value) VALUES ($1, jsonb_build_object($2::text, $3::jsonb))
     ON CONFLICT (key) DO UPDATE SET value = settings.value || jsonb_build_object($2::text, coalesce(settings.value -> $2::text, '{}'::jsonb) || $3::jsonb), updated_at = now()`,
    [SERVICES_ROW, service, JSON.stringify(choice)],
  );
}

// ---------- what the app sees ----------

/** A source's settings for the app: values, which secrets are set (never what they are), its state, and whether it's ready. */
async function publicSettings(m: SourceManifest, fresh: boolean) {
  const s = (await loadRows([m])).get(settingsRow(storageKeyOf(m.id)));
  const set = setFields(m, s);
  const values: Record<string, SettingValue | null> = {};
  const secrets: Record<string, boolean> = {};
  for (const f of m.settings ?? []) {
    if (f.kind === "secret") secrets[f.id] = set.has(f.id);
    else values[f.id] = s?.values?.[f.id] ?? settingDefault(f);
  }
  const out: Record<string, unknown> = {
    id: m.id,
    values,
    secrets,
    state: s?.state ?? {},
    ready: settingsComplete(m.settings, set) && (serverOf(m.id)?.available?.() ?? true),
    setup: { encryption: secretBoxConfigured() },
  };
  const status = serverOf(m.id)?.settings?.status;
  if (fresh && status && s && out.ready) {
    const opened = await openStored(m, s);
    out.live = await status(opened).catch((error) => ({ problem: (error as { problem?: string }).problem ?? "failed" }));
    out.state = opened.state;
  }
  return out;
}

// ---------- routes ----------

type Json = (data: unknown, status?: number) => Response;

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new AthenaInputError("Invalid JSON body");
}

/** A source's refusal (a key it didn't accept) as the app expects it: its words, and why. */
function refused(json: Json, error: unknown): Response {
  const e = error as { status?: unknown; message?: unknown; problem?: unknown; reason?: unknown } | null;
  if (e && typeof e.status === "number" && typeof e.message === "string" && !(error instanceof AthenaInputError)) {
    return json({ error: e.message, reason: typeof e.problem === "string" ? e.problem : typeof e.reason === "string" ? e.reason : "failed" }, e.status);
  }
  throw error;
}

async function save(m: SourceManifest, b: Record<string, unknown>, json: Json): Promise<Response> {
  const fields = new Map((m.settings ?? []).map((f) => [f.id, f]));
  const s = (await loadRows([m])).get(settingsRow(storageKeyOf(m.id)));
  const values: Record<string, SettingValue> = { ...(s?.values ?? {}) };
  const sealed: Record<string, string> = { ...(s?.secrets ?? {}) };
  const plain = new Map<string, string>();
  const changed = new Set<string>();
  const given = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
  for (const [id, v] of Object.entries({ ...given(b.values), ...given(b.secrets) })) {
    const f = fields.get(id);
    if (!f) throw new AthenaInputError(`${m.label} has no setting called ${id}`);
    if (v === null) {
      if (f.kind === "secret") delete sealed[id];
      else delete values[id];
      changed.add(id);
      continue;
    }
    const r = checkSettingValue(f, v);
    if ("problem" in r) return json({ error: r.problem, reason: "format", field: id }, 400);
    if (f.kind === "secret") {
      if (!secretBoxConfigured()) return json({ error: "Set CONNECTOR_ENCRYPTION_KEY on the server before adding a key (see the README).", reason: "setup" }, 503);
      plain.set(id, String(r.ok));
    } else values[id] = r.ok;
    changed.add(id);
  }
  if (!changed.size) throw new AthenaInputError("Nothing to save");

  // The source sees what it's about to be: stored values, then the new ones, secrets opened.
  const next = await openStored(m, { values, secrets: Object.fromEntries(Object.entries(sealed).filter(([k]) => !plain.has(k))), state: s?.state });
  for (const [k, v] of plain) next.values[k] = v;
  let state = { ...(s?.state ?? {}) };
  try {
    const extra = await serverOf(m.id)?.settings?.check?.(next, changed);
    if (extra?.values) Object.assign(values, extra.values);
    if (extra?.state) state = { ...state, ...extra.state };
  } catch (error) {
    return refused(json, error);
  }
  for (const [k, v] of plain) sealed[k] = seal(v, settingsSecretContext(storageKeyOf(m.id), k));
  await store(m, { values, secrets: sealed, state: { ...state, saved_at: new Date().toISOString() } });
  return json(await publicSettings(m, false));
}

export async function handleSourceSettingsRoutes(req: Request, url: URL, path: string[], json: Json): Promise<Response | null> {
  // The path's segments after /api: ["services"], ["sources", id, "settings", …].
  const segments = path[0] === "api" ? path.slice(1) : path;
  const [first, id, part, sub, field] = segments;
  if (first === "services" && segments.length === 1) {
    if (req.method === "GET") return json(await servicesState());
    if (req.method !== "PUT") return json({ error: "Method not allowed" }, 405);
    const b = await body(req);
    const service = String(b.service ?? "");
    const choice: ServiceChoice = {};
    if (typeof b.use === "string") choice.use = b.use;
    if (b.backup === null || typeof b.backup === "string") choice.backup = b.backup as string | null;
    const problem = choiceProblem(SOURCE_MANIFESTS, service, choice);
    if (problem || !isServiceId(service)) throw new AthenaInputError(problem ?? "That isn't a service Athena has");
    await saveChoice(service, choice);
    return json(await servicesState());
  }
  if (first !== "sources" || part !== "settings") return null;
  const m = manifestOf(id ?? "");
  if (!m?.settings?.length) return json({ error: "Not found" }, 404);

  if (sub === "options" && field && segments.length === 5) {
    if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const list = serverOf(m.id)?.settings?.options?.[field];
    if (!list) return json({ error: "Not found" }, 404);
    const s = (await loadRows([m])).get(settingsRow(storageKeyOf(m.id)));
    if (!s) return json({ error: `Set up ${m.label} first.`, reason: "not_connected" }, 503);
    const opened = await openStored(m, s);
    try {
      return json({ options: await list(opened), selected: opened.values[field] ?? null });
    } catch (error) {
      return refused(json, error);
    }
  }
  if (segments.length !== 3) return null;
  if (req.method === "GET") return json(await publicSettings(m, url.searchParams.get("fresh") === "1"));
  if (req.method === "PUT") return save(m, await body(req), json);
  if (req.method === "DELETE") {
    await qRaw(`DELETE FROM settings WHERE key = $1`, [settingsRow(storageKeyOf(m.id))]);
    return json(await publicSettings(m, false));
  }
  return json({ error: "Method not allowed" }, 405);
}
