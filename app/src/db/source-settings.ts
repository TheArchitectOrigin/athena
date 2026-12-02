/**
 * The app's side of source settings and services (netlify/lib/source-settings.ts): what each source is set up with,
 * and which source does each service. A secret goes up once, when it's typed, and never comes back: the server only
 * says whether it's set. Nothing here is cached on the device.
 *
 * Sample mode answers from made-up data kept in memory, so Services and a source's page can be tried without a server.
 */
import { ApiError, getToken, isSampleMode } from "./api";
import type { ServiceChoice, ServiceId, SettingValue } from "../../../lib/source-settings";
import type { VoiceProblem } from "../../../lib/capabilities/voice";
import { sample } from "./sample-source-settings";

export type SettingsProblem = VoiceProblem | "setup" | "format";

/** A source's settings as the app sees them. */
export interface SourceSettingsState {
  id: string;
  values: Record<string, SettingValue | null>;
  /** Whether each secret is set. Never what it is. */
  secrets: Record<string, boolean>;
  /** The source's own notes: `labels` (a value's name), `problem` (a key refused), `connected_at`, `checked_at`. */
  state: { labels?: Record<string, string | null>; problem?: SettingsProblem | null; connected_at?: string; checked_at?: string; [k: string]: unknown };
  ready: boolean;
  setup: { encryption: boolean };
  /** Read fresh from the source (?fresh=1): ElevenLabs' credits. */
  live?: Record<string, unknown>;
}

export interface SettingOption {
  value: string;
  label: string;
  detail?: string;
  group?: string;
  preview?: string | null;
}

export interface ServiceState {
  id: ServiceId;
  choice: ServiceChoice;
  resolved: { use: string | null; backup: string | null; why: "chosen" | "default" | "fallback" | "none" };
  sources: Array<{ id: string; ready: boolean; problem: string | null }>;
}

/** A failure that says what went wrong at the source. */
export class SettingsApiError extends ApiError {
  constructor(
    message: string,
    status: number,
    readonly reason: SettingsProblem | null,
    readonly field: string | null = null,
  ) {
    super(message, status);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new SettingsApiError("Couldn't reach Athena. Check your connection.", 0, "unreachable");
  }
  if (res.ok) return (await res.json()) as T;
  let message = `${res.status} ${res.statusText}`;
  let reason: SettingsProblem | null = null;
  let field: string | null = null;
  try {
    const body = (await res.json()) as { error?: string; reason?: SettingsProblem; field?: string };
    if (body.error) message = body.error;
    reason = body.reason ?? null;
    field = body.field ?? null;
  } catch {
    // not JSON
  }
  throw new SettingsApiError(message, res.status, reason, field);
}

// ---------- a source's settings ----------

export async function fetchSourceSettings(id: string, opts: { fresh?: boolean } = {}): Promise<SourceSettingsState> {
  if (isSampleMode()) return sample.settings(id, !!opts.fresh);
  return call(`/sources/${encodeURIComponent(id)}/settings${opts.fresh ? "?fresh=1" : ""}`);
}

/** Save some of a source's settings. A secret set to null is forgotten. The source checks them first (a key against its service). */
export async function saveSourceSettings(id: string, change: { values?: Record<string, SettingValue | null>; secrets?: Record<string, string | null> }): Promise<SourceSettingsState> {
  if (isSampleMode()) return sample.save(id, change);
  return call(`/sources/${encodeURIComponent(id)}/settings`, { method: "PUT", body: JSON.stringify(change) });
}

export async function forgetSourceSettings(id: string): Promise<SourceSettingsState> {
  if (isSampleMode()) return sample.forget(id);
  return call(`/sources/${encodeURIComponent(id)}/settings`, { method: "DELETE" });
}

/** A select's choices, listed by the source (a voice list). */
export async function fetchSettingOptions(id: string, field: string): Promise<{ options: SettingOption[]; selected: string | null }> {
  if (isSampleMode()) return sample.options(id, field);
  return call(`/sources/${encodeURIComponent(id)}/settings/options/${encodeURIComponent(field)}`);
}

// ---------- services ----------

export async function fetchServices(): Promise<ServiceState[]> {
  if (isSampleMode()) return sample.services();
  return (await call<{ services: ServiceState[] }>("/services")).services;
}

/** Pick the source for a service, or its backup (null: none). */
export async function chooseService(service: ServiceId, choice: ServiceChoice): Promise<ServiceState[]> {
  if (isSampleMode()) return sample.choose(service, choice);
  return (await call<{ services: ServiceState[] }>("/services", { method: "PUT", body: JSON.stringify({ service, ...choice }) })).services;
}
