// The gateway's list of models: api.netlify.com/api/v1/ai-gateway/providers (no key; nothing of the owner's is sent).
// Kept for a day in memory and in the `settings` row `ai_gateway_models`; when it can't be read, Athena uses the last
// copy it has, else the snapshot committed beside this file.
import snapshot from "./models-snapshot.json";
import type { ModelList } from "../../lib/capabilities/ai.server";
import manifest from "./manifest";

const GATEWAY_URL = "https://api.netlify.com/api/v1/ai-gateway/providers";
const DAY_MS = 24 * 60 * 60 * 1000;
const ROW = "ai_gateway_models";
const CARRIES: readonly string[] = manifest.capabilities.ai.carries;

/** The list as the gateway gives it, checked: the makers it carries, each an array of model ids. Null for anything else. */
export function readGatewayList(raw: unknown, fetchedAt: string): ModelList | null {
  const providers = (raw as { providers?: unknown } | null)?.providers;
  if (!providers || typeof providers !== "object") return null;
  const out: ModelList["providers"] = {};
  for (const p of CARRIES) {
    const models = (providers as Record<string, { models?: unknown }>)[p]?.models;
    if (Array.isArray(models)) out[p] = { models: models.filter((m): m is string => typeof m === "string" && m.length > 0 && m.length <= 200) };
  }
  return Object.keys(out).length ? { fetched_at: fetchedAt, providers: out } : null;
}

export const SNAPSHOT: ModelList = snapshot as ModelList;

let memory: ModelList | null = null;

/** For tests: forget the copy held in memory, or hold this one. */
export function forgetGatewayList(list: ModelList | null = null): void {
  memory = list;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

async function readKept(): Promise<ModelList | null> {
  try {
    const { qRaw } = await import("../../lib/db");
    const [row] = await qRaw<{ value: ModelList }>(`SELECT value FROM settings WHERE key = $1`, [ROW]);
    return row?.value ? readGatewayList(row.value, row.value.fetched_at) : null;
  } catch {
    return null;
  }
}

async function keep(list: ModelList): Promise<void> {
  try {
    const { qRaw } = await import("../../lib/db");
    await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [ROW, JSON.stringify(list)]);
  } catch {
    // Not kept: the next request reads the gateway again.
  }
}

const fresh = (l: ModelList, now: number): boolean => now - Date.parse(l.fetched_at) < DAY_MS;

/** The gateway's list, at most a day old where it can be read. */
export async function gatewayList(opts: { fetch?: Fetch; now?: Date } = {}): Promise<{ list: ModelList; source: "live" | "kept" | "snapshot" }> {
  const now = (opts.now ?? new Date()).getTime();
  if (memory && fresh(memory, now)) return { list: memory, source: "kept" };
  const kept = await readKept();
  if (kept && fresh(kept, now)) {
    memory = kept;
    return { list: kept, source: "kept" };
  }
  try {
    const res = await (opts.fetch ?? fetch)(GATEWAY_URL, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`gateway list: ${res.status}`);
    const list = readGatewayList(await res.json(), new Date(now).toISOString());
    if (!list) throw new Error("gateway list: unexpected shape");
    memory = list;
    await keep(list);
    return { list, source: "live" };
  } catch (error) {
    console.warn("Athena models: couldn't read the gateway's list", (error as Error).message?.slice(0, 120));
    // An older copy is still newer than the snapshot.
    if (kept && Date.parse(kept.fetched_at) > Date.parse(SNAPSHOT.fetched_at)) return { list: kept, source: "kept" };
    return { list: SNAPSHOT, source: "snapshot" };
  }
}
