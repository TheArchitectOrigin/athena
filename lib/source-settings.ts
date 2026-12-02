/**
 * Source settings and services, the pure half: shared by the app, the server and the tests.
 *
 * - Settings: what a source's manifest asks the owner for (lib/sources/types.ts SourceSetting). checkSettingValue()
 *   is the one place a value is judged; defaults come from the manifest.
 * - Services: jobs any source can do, where the owner picks which one does it, with an optional backup, in
 *   Settings → Services. A service is a capability id; a source offers it when one of its connections provides it,
 *   so a new source shows up on Services with no change here. resolveService() says which source runs.
 *
 * Storage is netlify/lib/source-settings.ts.
 */
import type { CapabilityId, SourceManifest, SourceSetting } from "./sources/types";

// ---------- services ----------

/** Each service, in the order Services lists them. Later: art, ai. */
export const SERVICES = [
  { id: "voice.listen", label: "Listening", detail: "Writes down what you say in Talk, dictation and spoken questions", icon: "mic" },
  { id: "voice.speak", label: "Speaking", detail: "Athena's voice when you talk with it in Ask", icon: "headphones" },
  { id: "map.tiles", label: "Maps", detail: "Draws the map of each day and of each Place", icon: "pin", task: "drawing maps" },
  { id: "geocode", label: "Place search", detail: "Finds an address or a town, and names the places you stop", icon: "search" },
  { id: "search.web", label: "Web search", detail: "Looks things up online when you ask", icon: "globe" },
  { id: "fx", label: "Exchange rates", detail: "Shows AI spend in your own currency", icon: "wallet" },
] as const satisfies ReadonlyArray<{ id: CapabilityId; label: string; detail: string; /** app/src/components/icons.ts */ icon: string; /** In a sentence, when the label won't do ("Use Stadia Maps for drawing maps?"). Defaults to the label. */ task?: string }>;

export type ServiceId = (typeof SERVICES)[number]["id"];
export const SERVICE_IDS: readonly ServiceId[] = SERVICES.map((s) => s.id);
export const isServiceId = (v: unknown): v is ServiceId => typeof v === "string" && (SERVICE_IDS as readonly string[]).includes(v);

/**
 * The owner's choice for one service. `use` missing: the default. `backup` missing: the default source when it isn't
 * the one in use, else the one marked backup; null: none.
 */
export interface ServiceChoice {
  use?: string;
  backup?: string | null;
}
export type ServiceChoices = Partial<Record<ServiceId, ServiceChoice>>;

/** The sources that offer a service, in directory order. */
export function providersOf(manifests: readonly SourceManifest[], service: ServiceId): SourceManifest[] {
  return manifests.filter((m) => m.connections.some((c) => (c.provides as readonly string[]).includes(service))).sort((a, b) => a.order - b.order);
}

/** What a source says about a service in its manifest: the model or what it does, whether it listens live, names spots. */
export interface ServiceMeta {
  model?: string;
  about?: string;
  live?: true;
  reverse?: true;
  default?: true;
  backup?: true;
}
export function serviceMeta(m: SourceManifest, service: ServiceId): ServiceMeta {
  return ((m.capabilities as Record<string, unknown>)[service] ?? {}) as ServiceMeta;
}

/** Which source does a service, and which takes over when it fails. */
export interface ResolvedService {
  use: string | null;
  backup: string | null;
  /** chosen: the owner's pick. default: nothing picked. fallback: the pick isn't ready, so this runs instead. */
  why: "chosen" | "default" | "fallback" | "none";
}

/**
 * The source that runs a service: the owner's pick when it's ready, else the one marked default, else the first ready
 * one. `ready` is the set of source ids set up well enough to use. `need` narrows to sources that can (Talk needs live
 * listening).
 */
export function resolveService(
  manifests: readonly SourceManifest[],
  service: ServiceId,
  ready: ReadonlySet<string>,
  choice: ServiceChoice | undefined,
  need: (m: SourceManifest) => boolean = () => true,
): ResolvedService {
  const offered = providersOf(manifests, service).filter(need);
  const usable = offered.filter((m) => ready.has(m.id));
  const fallback = usable.find((m) => serviceMeta(m, service).default) ?? usable[0] ?? null;
  const picked = choice?.use ? usable.find((m) => m.id === choice.use) : undefined;
  const use = picked ?? fallback;
  if (!use) return { use: null, backup: null, why: "none" };
  const why = picked ? "chosen" : choice?.use && offered.some((m) => m.id === choice.use) ? "fallback" : "default";
  let backup: string | null = null;
  if (choice?.backup === null) backup = null;
  else if (choice?.backup) backup = usable.some((m) => m.id === choice.backup) && choice.backup !== use.id ? choice.backup : null;
  else {
    const d = usable.find((m) => m.id !== use.id && serviceMeta(m, service).default) ?? usable.find((m) => m.id !== use.id && serviceMeta(m, service).backup);
    backup = d?.id ?? null;
  }
  return { use: use.id, backup, why };
}

/** One service as Services shows it: the owner's choice, what runs, and every source that offers it. */
export interface ServiceView {
  id: ServiceId;
  choice: ServiceChoice;
  resolved: ResolvedService;
  sources: Array<{ id: string; ready: boolean; problem: string | null }>;
}

/**
 * Every service, from the manifests alone: which sources offer it (those `implemented` says can), which of them are
 * ready, and which runs. The server answers GET /api/services with this; sample mode draws from it too.
 */
export function servicesView(
  manifests: readonly SourceManifest[],
  ready: ReadonlySet<string>,
  choices: ServiceChoices,
  opts: { problem?: (id: string) => string | null; implemented?: (m: SourceManifest, service: ServiceId) => boolean } = {},
): ServiceView[] {
  return SERVICE_IDS.map((id) => {
    const offered = providersOf(manifests, id).filter((m) => opts.implemented?.(m, id) ?? true);
    return {
      id,
      choice: choices[id] ?? {},
      resolved: resolveService(offered, id, ready, choices[id]),
      sources: offered.map((m) => ({ id: m.id, ready: ready.has(m.id), problem: opts.problem?.(m.id) ?? null })),
    };
  });
}

/** A choice a source can't take: an unknown service, a source that doesn't offer it, a backup that's the same source. */
export function choiceProblem(manifests: readonly SourceManifest[], service: string, choice: { use?: unknown; backup?: unknown }): string | null {
  if (!isServiceId(service)) return "That isn't a service Athena has";
  const ids = new Set(providersOf(manifests, service).map((m) => m.id));
  if (choice.use !== undefined && (typeof choice.use !== "string" || !ids.has(choice.use))) return "That source can't do this";
  if (choice.backup !== undefined && choice.backup !== null && (typeof choice.backup !== "string" || !ids.has(choice.backup))) return "That source can't be the backup";
  if (choice.backup && choice.backup === choice.use) return "A backup has to be a different source";
  return null;
}

// ---------- settings ----------

export type SettingValue = string | number | boolean;

/** The settings row a source's values are kept in (`settings` table), by its storage key. */
export const settingsRow = (storageKey: string): string => `source:${storageKey}`;
/** What a source's secret is sealed for (lib/secret-box.ts): its row and the field. */
export const settingsSecretContext = (storageKey: string, field: string): string => `settings\n${settingsRow(storageKey)}\n${field}`;

export const isRequired = (f: SourceSetting): boolean => f.required ?? f.kind === "secret";

/** A field's value when the owner hasn't set one. */
export function settingDefault(f: SourceSetting): SettingValue | null {
  if (f.kind === "secret") return null;
  if (f.kind === "toggle") return f.default ?? false;
  return f.default ?? null;
}

/** A value checked against its field, trimmed and in range; a string saying what's wrong otherwise. */
export function checkSettingValue(f: SourceSetting, v: unknown): { ok: SettingValue } | { problem: string } {
  switch (f.kind) {
    case "secret": {
      const s = typeof v === "string" ? v.trim() : "";
      if (!s || s.length > 500 || /\s/.test(s)) return { problem: `That doesn't look like a ${f.label.toLowerCase()}. Copy all of it and paste it again.` };
      if (f.shape && !f.shape.test.test(s)) return { problem: f.shape.hint };
      return { ok: s };
    }
    case "select": {
      const s = typeof v === "string" ? v.trim() : "";
      if (!s || s.length > 200) return { problem: `Pick a ${f.label.toLowerCase()} from the list` };
      if (f.options !== "server" && !f.options.some((o) => o.value === s)) return { problem: `Pick a ${f.label.toLowerCase()} from the list` };
      return { ok: s };
    }
    case "toggle":
      return typeof v === "boolean" ? { ok: v } : { problem: `${f.label}: on or off` };
    case "text": {
      if (typeof v !== "string") return { problem: `${f.label}: words only` };
      const s = v.trim();
      if (s.length > (f.max ?? 200)) return { problem: `${f.label} can be up to ${f.max ?? 200} characters` };
      return { ok: s };
    }
    case "number": {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
      if (!Number.isFinite(n)) return { problem: `${f.label}: a number` };
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return { problem: `${f.label} goes from ${f.min ?? "any"} to ${f.max ?? "any"}` };
      return { ok: n };
    }
  }
}

/** Whether a source has what it needs: every required field set. `set` holds the ids of fields with a value. */
export const settingsComplete = (fields: readonly SourceSetting[] | undefined, set: ReadonlySet<string>): boolean => (fields ?? []).every((f) => !isRequired(f) || set.has(f.id));
