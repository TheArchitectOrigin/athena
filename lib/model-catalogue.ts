/**
 * The models the owner can choose from: what the AI sources set up offer now (lib/capabilities/ai.server.ts
 * modelList: Netlify AI Gateway's public list, a maker's own models once its key is set, a server's own), joined with
 * Athena's notes on the models it knows, which each maker's manifest carries (lib/capabilities/ai.ts).
 *
 * Only the newest version of each model family is offered (familyOf,
 * shownModels). Dated snapshots and aliases are hidden, and where a maker's
 * ids name another maker in front (its `makers`), only its short list of
 * well-known makers is offered. A hidden model the owner already chose stays
 * valid: `listed` reads the whole list, not the shown part.
 *
 * A family whose newest version is itself old is hidden by name (the maker's
 * `hidden`, each with its reason).
 *
 * A model with no notes gets a plain name from its id (plainName: gemini-3.8-flash
 * is Gemini 3.8 Flash) and its maker's `unlisted` abilities or unknown ones, with no
 * blurb, speed or cost: the app says "Not tested with Athena" rather than
 * guessing, and a newer model never borrows an older one's notes. Nothing is
 * recommended. The one ability read from an id is a maker's own naming for
 * picture models (its `pictures.ids`).
 */
import { makerOf, makers, noteOf } from "./capabilities/ai-registry";
import { modelList, type ModelList } from "./capabilities/ai.server";
import { refKey, sameRef, type CatalogueModel, type ModelAbilities, type ModelRef } from "./model-types";

/** The AI sources' lists as Athena reads them: model ids per maker. */
export type GatewayList = ModelList;

/** Is this model one of its maker's picture models, by the maker's own naming? */
function picturesByName(ref: ModelRef): boolean {
  return !!makerOf(ref.provider)?.pictures?.ids.test(ref.model);
}

/** What Athena knows a model can do, from its maker's notes alone (no network). */
export function abilitiesOf(ref: ModelRef): ModelAbilities {
  const maker = makerOf(ref.provider);
  const n = noteOf(ref);
  const web = maker?.web ?? "handoff";
  if (n) return { tools: n.tools ?? true, vision: n.vision ?? true, images: n.images === true, web };
  if (maker?.unlisted) return { ...maker.unlisted, images: false, web };
  return { tools: "unknown", vision: "unknown", images: picturesByName(ref), web };
}

// ---------- plain names ----------

/** Words spelled the maker's way. */
const SPELLED: Readonly<Record<string, string>> = {
  deepseek: "DeepSeek",
  minimax: "MiniMax",
  glm: "GLM",
  oss: "OSS",
  vl: "VL",
  gpt: "GPT",
  customtools: "Custom Tools",
  multi: "Multi",
};
/** Words that say nothing to the owner: instruction tuning, and preview (the catalogue marks that itself). */
const UNSAID = new Set(["instruct", "it", "preview", "exp", "experimental"]);

/** One word of an id as it reads in a name: "27b" is 27B, "qwen3.8" is Qwen3.8, "4-5" pairs are joined before this. */
function plainWord(w: string): string {
  if (SPELLED[w]) return SPELLED[w];
  if (/^a?\d+(\.\d+)?[bt]$/.test(w) || /^\d+x\d+b$/.test(w)) return w.toUpperCase().replace("X", "x"); // 27B, A3B, 8x22B
  if (/^\d+(\.\d+)*[a-z]$/.test(w)) return w.slice(0, -1) + (w.endsWith("o") ? "o" : w.slice(-1).toUpperCase()); // 4.6V; GPT's 4o
  if (/^o\d/.test(w)) return w; // OpenAI's o3
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/**
 * A name read from a model's id, for a model with no notes: "gemini-3.8-flash" is "Gemini 3.8
 * Flash", "qwen/qwen3.8-27b" is "Qwen3.8 27B", "claude-opus-4-5" is "Claude Opus 4.5". Only the name: no blurb, speed
 * or cost is read from an id.
 */
export function plainName(ref: ModelRef): string {
  let id = ref.model.replace(/^~/, "");
  if (makerOf(ref.provider)?.makers && id.includes("/")) id = id.slice(id.indexOf("/") + 1);
  const [base, variant] = id.split(":");
  const full = /-((?:19|20)\d\d)-?(\d\d)-?(\d\d)$/.exec(base);
  const body = full ? base.slice(0, full.index) : base;
  const words: string[] = [];
  for (const tok of body.split(/[-_\s]+/).filter(Boolean)) {
    const prev = words[words.length - 1];
    // Anthropic's and Mistral's versions are split by a dash: claude-opus-4-5 is Opus 4.5.
    if (/^\d{1,2}$/.test(tok) && prev && /^\d{1,2}$/.test(prev)) {
      words[words.length - 1] = `${prev}.${tok}`;
      continue;
    }
    if (!UNSAID.has(tok)) words.push(tok);
  }
  // Mistral's date-named releases whose number the maker knows (its `dated`): mistral-small-2603 is Mistral Small 4.
  const known = datedOf(ref);
  if (known && /^\d{4}$/.test(words[words.length - 1] ?? "")) words.splice(words.length - 1, 1);
  if (known) {
    const size = words.findIndex((w) => SIZE.test(w));
    words.splice(size < 0 ? words.length : size, 0, known.join("."));
  }
  let name = words.map(plainWord).join(" ");
  name = name.replace(/^GPT (?=\d)/, "GPT-").replace(/^GPT OSS/, "GPT-OSS").replace(/Multi Agent/, "Multi-Agent");
  // OpenAI writes its small sizes in lower case: GPT-5.4 mini.
  if (name.startsWith("GPT-")) name = name.replace(/ (Mini|Nano)\b/, (m) => m.toLowerCase());
  if (full) name += ` (${full[1]}-${full[2]}-${full[3]})`;
  if (variant) name += ` (${variant})`;
  return name || ref.model;
}

/** One catalogue entry for a model the gateway lists. Notes only from this exact id; nothing is recommended. */
export function describe(ref: ModelRef): CatalogueModel {
  const n = noteOf(ref);
  return {
    ref,
    name: n?.name ?? plainName(ref),
    blurb: n?.blurb ?? null,
    speed: n?.speed ?? null,
    cost: n?.cost ?? null,
    abilities: abilitiesOf(ref),
    recommended: false,
    preview: /(^|[-.:])(preview|exp|experimental)([-.:]|$)/.test(ref.model),
  };
}

// ---------- families: which models are shown ----------

/** One model id read as a family and a version: "claude-sonnet-4-5" is family claude-sonnet, version 4.5. */
export interface Family {
  /** Provider, maker and the id's words without version, size, date or preview: claude-sonnet with its maker in front. */
  key: string;
  /** [4, 5]. Empty when the id has no number. */
  version: number[];
  /** A date in the id (YYYYMMDD, YYYY-MM-DD, or Mistral's and DeepSeek's four digits), digits only. */
  date: string | null;
  /** Named only by its date ("mistral-small-2603"): ranked by date, above the numbered ones, unless its maker's `dated` knows its number. */
  dateOnly: boolean;
}

/** Words in an id that don't make a different model: instruction tuning, a preview, the word chat. */
const NOISE = new Set(["instruct", "it", "chat", "preview", "exp", "experimental"]);
/** Sizes: 27b, 2.4t, a22b (active parameters), 8x22b. A size is the same model, so it doesn't split a family. */
const SIZE = /^(a?\d+(\.\d+)?[bt]|\d+x\d+b)$/;
/** An alias for whatever is newest: hidden, since the version it points at is listed itself. */
const ALIAS = /(^~|(^|[-/])latest$)/;
/** OpenRouter's routing variants ("model:free"). */
const VARIANT = /:/;
/** Safety classifiers: they label text, they don't answer. */
const NOT_FOR_CHAT = /(^|-)(guard|safeguard|content-safety)(-|$)/;

/** Families hidden by name, by refKey, each with why: every maker's `hidden`. */
export function hiddenModels(): Readonly<Record<string, string>> {
  return Object.fromEntries(makers().flatMap((m) => Object.entries(m.capabilities.ai!.maker!.hidden ?? {}).map(([id, why]) => [`${m.id}/${id}`, why])));
}

/** The release number of an id named by date, when its maker knows it. */
const datedOf = (ref: ModelRef): number[] | undefined => makerOf(ref.provider)?.dated?.[ref.model];

/** A model id as a family and version. Null for an alias or a routing variant, which are never a family's own model. */
export function familyOf(ref: ModelRef): Family | null {
  if (ALIAS.test(ref.model) || VARIANT.test(ref.model) || ref.model === "chat-latest") return null;
  let maker = "";
  let rest = ref.model;
  if (makerOf(ref.provider)?.makers) {
    const slash = rest.indexOf("/");
    if (slash <= 0) return null;
    maker = rest.slice(0, slash);
    rest = rest.slice(slash + 1);
  }
  let date: string | null = null;
  const full = /-(\d{4})-?(\d{2})-?(\d{2})$/.exec(rest);
  const short = /-(\d{4})$/.exec(rest);
  if (full && /^(19|20)\d\d$/.test(full[1])) {
    date = full[1] + full[2] + full[3];
    rest = rest.slice(0, full.index);
  } else if (short) {
    date = short[1];
    rest = rest.slice(0, short.index);
  }
  const words: string[] = [];
  let version: number[] | null = null;
  let open = false;
  for (const tok of rest.split("-")) {
    if (open && /^\d{1,2}$/.test(tok)) {
      version!.push(Number(tok)); // claude-opus-4-5, mistral-large-4-0
      continue;
    }
    open = false;
    if (NOISE.has(tok) || SIZE.test(tok)) continue;
    const m: RegExpExecArray | null = version ? null : /^([a-z]*)(\d+(?:\.\d+)*)([a-z]*)$/.exec(tok);
    if (m) {
      version = m[2].split(".").map(Number);
      open = !m[2].includes(".");
      if (m[1] && m[1] !== "v") words.push(m[1]); // qwen3 → qwen; v4 → 4; kimi-k2 keeps its k
      if (m[3] && m[3] !== "o") words.push(m[3]); // gpt-4o is a GPT; glm-4.5v is GLM's vision line
      continue;
    }
    if (tok) words.push(tok);
  }
  const known = datedOf(ref);
  return {
    key: `${ref.provider}:${maker ? maker + "/" : ""}${words.join("-")}`,
    version: known ?? version ?? [],
    date,
    dateOnly: !known && !version && !!date,
  };
}

/** Newer first: a higher number; an id named only by date above numbered ones; then the later date. */
function compareVersions(a: Family, b: Family): number {
  if (a.dateOnly !== b.dateOnly) return a.dateOnly ? -1 : 1;
  if (!a.dateOnly) {
    if (!a.version.length !== !b.version.length) return a.version.length ? -1 : 1;
    for (let i = 0; i < Math.max(a.version.length, b.version.length); i++) {
      // The minor number reads as a decimal: Grok 4.20 is 4.2, before 4.3.
      const at = (v: number[]) => (i === 1 ? Number(`0.${v[i] ?? 0}`) : (v[i] ?? 0));
      const d = at(b.version) - at(a.version);
      if (d) return d;
    }
  }
  return (b.date ?? "").localeCompare(a.date ?? "");
}

/** The step a model is on in its family. Sizes of one version share a step; ids named by date are a step each. */
const stepOf = (f: Family) => (f.dateOnly ? `@${f.date}` : f.version.join("."));

interface Ranked {
  ref: ModelRef;
  family: Family;
}

/** Every listed model that could be shown, by family, newest first. Aliases, snapshots, and makers not offered left out. */
function families(list: GatewayList): Map<string, Ranked[]> {
  const out = new Map<string, Ranked[]>();
  const hidden = hiddenModels();
  for (const provider of makers().map((m) => m.id)) {
    const ids = list.providers[provider]?.models;
    if (!Array.isArray(ids)) continue;
    const all = new Set(ids);
    for (const model of all) {
      const ref = { provider, model };
      if (!offered(ref) || Object.hasOwn(hidden, refKey(ref))) continue;
      const family = familyOf(ref);
      if (!family) continue;
      // A dated snapshot of an id that's listed without its date.
      if (family.date && (/\d{8}$|\d{4}-\d{2}-\d{2}$/.test(model) || all.has(model.replace(/-\d{4}$/, "")))) continue;
      const group = out.get(family.key) ?? [];
      group.push({ ref, family });
      out.set(family.key, group);
    }
  }
  for (const group of out.values()) group.sort((a, b) => compareVersions(a.family, b.family) || a.ref.model.localeCompare(b.ref.model));
  return out;
}

/** Where ids name a maker in front: a maker Athena offers, and a line it offers. Safety classifiers aren't offered anywhere. */
function offered(ref: ModelRef): boolean {
  const offers = makerOf(ref.provider)?.makers;
  if (!offers) return !NOT_FOR_CHAT.test(ref.model);
  const slash = ref.model.indexOf("/");
  const maker = ref.model.slice(0, slash);
  const line = ref.model.slice(slash + 1);
  if (slash <= 0 || !Object.hasOwn(offers, maker)) return false;
  const only = offers[maker];
  return (!only || only.test(line)) && !NOT_FOR_CHAT.test(line);
}

/** The models the catalogue shows: in each family, the newest version only (every size of it). */
export function shownModels(list: GatewayList): ModelRef[] {
  const out: ModelRef[] = [];
  for (const group of families(list).values()) {
    const steps: string[] = [];
    for (const m of group) {
      const step = stepOf(m.family);
      if (!steps.includes(step)) steps.push(step);
      if (steps.length > 1) break;
      out.push(m.ref);
    }
  }
  return out;
}

/** The newest shown model in this model's family, when it's newer than this one. Null when it's the newest, or has no family. */
export function newerVersion(ref: ModelRef, list: GatewayList): ModelRef | null {
  const family = familyOf(ref);
  if (!family) return null;
  const top = families(list).get(family.key)?.[0];
  return top && compareVersions(top.family, family) < 0 && !sameRef(top.ref, ref) ? top.ref : null;
}

/** Is this model on this copy of the gateway's list (shown or not)? */
export function onList(ref: ModelRef, list: GatewayList): boolean {
  return !!list.providers[ref.provider]?.models.includes(ref.model);
}

/**
 * The catalogue: the shown models, plus any in `include` that the gateway still lists (the owner's hidden choices, so
 * the app can name them). By provider, then family, newest first.
 */
export function joinCatalogue(list: GatewayList, include: ModelRef[] = []): CatalogueModel[] {
  const refs = shownModels(list);
  for (const ref of include) if (onList(ref, list) && !refs.some((r) => sameRef(r, ref))) refs.push(ref);
  const ids = makers().map((m) => m.id);
  const order = (m: CatalogueModel) => ids.indexOf(m.ref.provider);
  const fam = new Map(refs.map((r) => [refKey(r), familyOf(r)]));
  return refs
    .map(describe)
    .sort((a, b) => {
      const fa = fam.get(refKey(a.ref));
      const fb = fam.get(refKey(b.ref));
      return order(a) - order(b) || (fa?.key ?? a.ref.model).localeCompare(fb?.key ?? b.ref.model) || (fa && fb ? compareVersions(fa, fb) : 0) || a.ref.model.localeCompare(b.ref.model);
    });
}

export interface Catalogue {
  models: CatalogueModel[];
  updated_at: string;
}

/** The catalogue; `include` adds models the owner chose that are listed but not shown (see joinCatalogue). */
export async function getCatalogue(opts: { include?: ModelRef[] } = {}): Promise<Catalogue> {
  const { list, fetched_at } = await modelList();
  return { models: joinCatalogue(list, opts.include), updated_at: fetched_at };
}

/** Is this model on an AI source's list now? */
export async function listed(ref: ModelRef): Promise<boolean> {
  return onList(ref, (await modelList()).list);
}
