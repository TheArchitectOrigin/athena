/**
 * AI's server half: from here on every source whose connections provide "ai" hands defineServer an implementation,
 * which says where a model's requests go with its settings (a key, an address), and which models it offers now.
 *
 * Routing: a model runs on its maker's own source when that is set up (the owner's key on its page), else through a
 * gateway that carries the maker and can reach it on this deploy (Netlify AI Gateway). lib/llm builds the client from
 * the maker's protocol and the endpoint chosen here, so core never names a maker.
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";
import type { SourceManifest } from "../sources/types";
import type { SourceServer } from "../../netlify/lib/sources";
import { aiSources, gatewaysFor, makerOf, makers, useTestAiSources } from "./ai-registry";
import type { AiModelRef, AiSourceView } from "./ai";
import { ProviderUnavailable } from "../llm/errors";

export { ProviderUnavailable };

/**
 * Where one model's requests go. For a "messages" maker, nothing set means the SDK's own environment (the gateway's
 * injected variables, read fresh for each client). `key` missing for a server that takes none (Ollama).
 */
export interface AiEndpoint {
  base?: string;
  key?: string;
}

/** Model ids by maker, as one AI source offers them now. */
export interface ModelList {
  fetched_at: string;
  providers: Partial<Record<string, { models: string[] }>>;
}

export interface AiImplementation {
  /** Where this model's requests go with these settings, read fresh for each call; null when it can't reach the model now. */
  endpoint(s: OpenSettings, ref: AiModelRef): AiEndpoint | null;
  /**
   * The models it offers now, by maker, and how fresh the list is: "live" just read, "kept" a recent copy, "snapshot"
   * a committed copy that can't say a model has gone. Missing: a maker offers the models it has notes on.
   */
  models?(s: OpenSettings): Promise<{ list: ModelList; source: "live" | "kept" | "snapshot" }>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    ai: AiImplementation;
  }
}

// ---------- the sources ----------

let extraServers: SourceServer[] = [];

/** For tests: AI sources declared in the test, with their server halves, seen as if they were in sources/. */
export function useTestAiServers(sources: Array<{ manifest: SourceManifest; server: SourceServer }>): void {
  useTestAiSources(sources.map((s) => s.manifest));
  extraServers = sources.map((s) => s.server);
}

async function serverOf(id: string): Promise<SourceServer | undefined> {
  const own = extraServers.find((s) => s.id === id);
  if (own) return own;
  const { SOURCE_SERVERS } = await import("../../sources/server");
  return SOURCE_SERVERS.find((s) => s.id === id);
}

/** One AI source as it stands now: its implementation, settings, and whether everything it asks for is set. */
interface Standing {
  manifest: SourceManifest;
  impl: AiImplementation;
  settings: OpenSettings;
  complete: boolean;
}

const blank = (m: SourceManifest): OpenSettings => ({ id: m.id, values: {}, state: {}, note: async () => undefined });

/** Every AI source with its settings opened. No database (a unit test, a script): each with its defaults. */
export async function aiStanding(): Promise<Standing[]> {
  const all = aiSources();
  let opened: Map<string, { settings: OpenSettings; complete: boolean }> | null = null;
  try {
    const { openSourceSettings } = await import("../../netlify/lib/source-settings");
    opened = await openSourceSettings(all);
  } catch (error) {
    console.warn("Athena AI: couldn't read the AI sources' settings", (error as Error).message?.slice(0, 120));
  }
  const out: Standing[] = [];
  for (const m of all) {
    const server = await serverOf(m.id);
    const impl = server?.capabilities?.ai as AiImplementation | undefined;
    if (!impl) continue;
    const o = opened?.get(m.id);
    const required = (m.settings ?? []).some((f) => f.required ?? f.kind === "secret");
    out.push({ manifest: m, impl, settings: o?.settings ?? blank(m), complete: o?.complete ?? !required });
  }
  return out;
}

/** The source and endpoint a model runs on now: its maker's own when set up, else the first gateway that can reach it. */
export function routeIn(standing: readonly Standing[], ref: AiModelRef): { via: string; endpoint: AiEndpoint } | null {
  if (!makerOf(ref.provider)) return null;
  const own = standing.find((s) => s.manifest.id === ref.provider);
  if (own?.complete) {
    const e = own.impl.endpoint(own.settings, ref);
    if (e) return { via: own.manifest.id, endpoint: e };
  }
  for (const g of gatewaysFor(ref.provider)) {
    const s = standing.find((x) => x.manifest.id === g.id);
    if (!s?.complete) continue;
    const e = s.impl.endpoint(s.settings, ref);
    if (e) return { via: g.id, endpoint: e };
  }
  return null;
}

/** Where this model's requests go now. Throws ProviderUnavailable when nothing set up can reach it. */
export async function endpointFor(ref: AiModelRef): Promise<AiEndpoint> {
  const r = routeIn(await aiStanding(), ref);
  if (!r) throw new ProviderUnavailable(ref.provider);
  return r.endpoint;
}

/** Can this deploy reach each maker now (its own source set up, or a gateway that carries it)? */
export async function reachable(): Promise<Record<string, boolean>> {
  const standing = await aiStanding();
  // A maker is reachable when any of its models would route: asked with a model id it doesn't know, which no endpoint reads.
  return Object.fromEntries(makers().map((m) => [m.id, !!routeIn(standing, { provider: m.id, model: "" })]));
}

// ---------- the models on offer ----------

/** What every AI source set up offers now, by maker, and whether a gap in it means a model has gone. */
export async function modelList(): Promise<{ list: ModelList; trustGaps: boolean; fetched_at: string }> {
  const standing = await aiStanding();
  const providers: Record<string, Set<string>> = {};
  let trustGaps = true;
  let fetched = new Date(0).toISOString();
  const add = (maker: string, ids: readonly string[]) => {
    if (!makerOf(maker)) return;
    const set = (providers[maker] ??= new Set());
    for (const id of ids) if (typeof id === "string" && id && id.length <= 200) set.add(id);
  };
  for (const s of standing) {
    const ai = s.manifest.capabilities.ai!;
    // A gateway's list stands even before it's set up (it's built in); a maker's own only once its page is.
    if (!ai.carries && !s.complete) continue;
    if (s.impl.models) {
      try {
        const { list, source } = await s.impl.models(s.settings);
        for (const [maker, v] of Object.entries(list.providers)) if (v && (!ai.carries || ai.carries.includes(maker))) add(maker, v.models);
        if (source === "snapshot") trustGaps = false;
        if (Date.parse(list.fetched_at) > Date.parse(fetched)) fetched = list.fetched_at;
      } catch (error) {
        // Its models stay off the list until it answers; the rest still stand.
        console.warn(`Athena AI: couldn't read ${s.manifest.label}'s models`, (error as Error).message?.slice(0, 120));
        trustGaps = false;
      }
    } else if (ai.maker) add(s.manifest.id, (ai.maker.models ?? []).map((n) => n.id));
  }
  const list: ModelList = { fetched_at: fetched, providers: Object.fromEntries(Object.entries(providers).map(([k, v]) => [k, { models: [...v] }])) };
  return { list, trustGaps, fetched_at: fetched };
}

/** Every AI source as AI models lists it: whether it's set up and reaching its models, and any problem its page noted. */
export async function sourcesView(): Promise<AiSourceView[]> {
  const standing = await aiStanding();
  return standing.map((s) => {
    const ai = s.manifest.capabilities.ai!;
    const reaches = (maker: string) => s.complete && !!s.impl.endpoint(s.settings, { provider: maker, model: "" });
    const ready = ai.carries ? ai.carries.some(reaches) : reaches(s.manifest.id);
    const problem = typeof s.settings.state.problem === "string" ? s.settings.state.problem : null;
    return { id: s.manifest.id, ready, problem };
  });
}
