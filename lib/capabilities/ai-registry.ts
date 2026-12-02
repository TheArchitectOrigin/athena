/**
 * What AI models code reads from the registry (sources/index.ts) in place of a list of providers: the makers, their
 * notes, prices and agreements, the gateways and what they carry, and the default models. Pure: manifests only, shared
 * by the app and the server.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import type { SourceManifest } from "../sources/types";
import type { AiMaker, AiModelNote, AiModelRef } from "./ai";

/** Sources a test declares, seen as if they were in sources/ (useTestAiSources). */
let extra: SourceManifest[] = [];

/** For tests: AI sources declared in the test, added to the registry's until called again (or with none). */
export function useTestAiSources(ms: SourceManifest[]): void {
  extra = ms;
  cache = null;
}

let cache: { all: SourceManifest[]; byId: Map<string, SourceManifest> } | null = null;
function index() {
  if (cache) return cache;
  const all = [...SOURCE_MANIFESTS, ...extra].filter((m) => m.capabilities.ai).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  cache = { all, byId: new Map(all.map((m) => [m.id, m])) };
  return cache;
}

/** Every AI source, in directory order. */
export const aiSources = (): readonly SourceManifest[] => index().all;

/** Every maker, in directory order: the sources whose models can be chosen. */
export const makers = (): readonly SourceManifest[] => index().all.filter((m) => m.capabilities.ai?.maker);

/** Every gateway. */
export const gateways = (): readonly SourceManifest[] => index().all.filter((m) => m.capabilities.ai?.carries?.length);

/** An AI source's manifest. */
export const aiSource = (id: string): SourceManifest | undefined => index().byId.get(id);

/** A maker's own details, or undefined for an id that isn't one. */
export const makerOf = (id: string): AiMaker | undefined => index().byId.get(id)?.capabilities.ai?.maker;

/** Is this a maker's id? */
export const isMaker = (id: unknown): id is string => typeof id === "string" && !!makerOf(id);

/** The company, as the app names it ("Google"); the id when it isn't a maker. */
export const companyName = (id: string): string => makerOf(id)?.company ?? id;

/** Does sending to this maker need the owner's one-time agreement? */
export const needsAgreement = (id: string): boolean => makerOf(id)?.agreement !== false;

/** The gateways that carry a maker. */
export const gatewaysFor = (id: string): SourceManifest[] => gateways().filter((g) => g.capabilities.ai!.carries!.includes(id));

/** Athena's notes on one model. */
export function noteOf(ref: AiModelRef): AiModelNote | undefined {
  return makerOf(ref.provider)?.models?.find((n) => n.id === ref.model);
}

/** The models Athena uses when nothing is chosen: the first maker that names them. */
export function defaultModels(): { think: AiModelRef; everyday: AiModelRef; careful: AiModelRef } {
  const m = makers().find((x) => x.capabilities.ai!.maker!.defaults);
  if (!m) throw new Error("Athena: no AI source names the default models");
  const d = m.capabilities.ai!.maker!.defaults!;
  return { think: { provider: m.id, model: d.think }, everyday: { provider: m.id, model: d.everyday }, careful: { provider: m.id, model: d.careful } };
}

/** The maker a bare model id belongs to (AI spend sees only the id): the first whose `ids` match, else the defaults' maker. */
export function makerOfModel(model: string): string {
  return makers().find((m) => m.capabilities.ai!.maker!.ids?.test(model))?.id ?? defaultModels().think.provider;
}
