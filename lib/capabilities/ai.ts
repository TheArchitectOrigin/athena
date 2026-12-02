/**
 * AI: the models Athena thinks, writes and makes pictures with. Any source can provide them: its connection lists "ai",
 * its manifest says what it offers below, and its server half says where to send a request (./ai.server.ts).
 *
 * Two kinds of AI source:
 *  - a maker: a company's API (or a server like Ollama) that runs models of its own. Its manifest names the company,
 *    the API it speaks, Athena's notes on its models, their prices, and whether the owner agrees once before data
 *    goes to it. A model is named by its maker's source id and its own id: { provider: "<source id>", model }.
 *  - a gateway (Netlify AI Gateway): no models of its own; it reaches other makers' models, listed in `carries`.
 *
 * Which model does each job, the fallbacks and AI spend stay in core (lib/models.ts, lib/spend.ts); they read the
 * makers from the registry (./ai-registry.ts), so a new maker shows up on AI models with no change there.
 *
 * Pure: shared by the app, the server and the manifests.
 */

/** [input, output, cached input, audio input] in $ per million tokens. Cached is null where the maker has none. */
export type TokenPrice = readonly [input: number, output: number, cached: number | null, audio?: number];

/**
 * The API a maker speaks, by its shape: "messages" (a Messages API, Athena's own shape), "chat" (chat completions,
 * which many servers speak) or "generate" (generateContent). lib/llm turns each into Athena's shape.
 */
export type AiProtocol = "messages" | "chat" | "generate";

/** Athena's notes on one model, by its exact id. A listed model with no notes is "Not tested with Athena". */
export interface AiModelNote {
  id: string;
  /** "Claude Sonnet 5.5". */
  name: string;
  /** One line in the owner's words: what it's good at. */
  blurb?: string | null;
  speed?: "quick" | "balanced" | "slow" | null;
  /** Relative, 1 (cheapest) to 4: from list prices per million input tokens (pictures: per picture). */
  cost?: 1 | 2 | 3 | 4 | null;
  /** It can call Athena's tools. Defaults to true. */
  tools?: boolean;
  /** It can look at photos and PDF pages. Defaults to true. */
  vision?: boolean;
  /** It makes pictures. */
  images?: true;
}

/** How a "chat" maker's requests differ from the plain shape. */
export interface ChatDialect {
  /** The field the reply's length goes in. Defaults to max_tokens. */
  maxTokens?: "max_completion_tokens";
  /** How effort is asked for: `reasoning_effort` (for the models `reasons` matches) or a `reasoning` object. None: not asked. */
  effort?: "reasoning_effort" | "reasoning";
  /** Models that reason: they take the effort and max_completion_tokens, and refuse a temperature. */
  reasons?: RegExp;
}

/** A maker: what it runs, and what Athena needs to know to run it. */
export interface AiMaker {
  /** The company, as the app names it: "Google" for Gemini. */
  company: string;
  protocol: AiProtocol;
  /** "chat" only. */
  dialect?: ChatDialect;
  /** false: no agreement needed before data goes to it (Anthropic, whose handling Athena already relies on). */
  agreement?: false;
  /** It runs on a server at an address the owner gives, which may be anyone's: the agreement speaks of that server, not a company. */
  ownServer?: true;
  /** A line the agreement adds, when the maker passes requests on to others. */
  passesOn?: string;
  /** It runs web lookups itself; otherwise they're handed to Claude (lib/llm/web.ts). */
  web?: "native";
  /** It can search Athena's tools on its own side (tool search), so Ask offers it. */
  toolSearch?: true;
  /** What a model of its own with no notes can do. Missing: unknown. */
  unlisted?: { tools: boolean; vision: boolean };
  /** Athena's notes, one per exact model id. */
  models?: readonly AiModelNote[];
  /** Picture models by id, whether they can change a picture they're given, and the endpoint they use. */
  pictures?: { ids: RegExp; changes?: true; via: "generate" | "images" };
  /** Ids that are its own, for a call that only knows the id (AI spend). */
  ids?: RegExp;
  /** Its ids carry the maker in front ("deepseek/deepseek-v4"); only these makers are offered, each with the lines offered (null: all). */
  makers?: Readonly<Record<string, RegExp | null>>;
  /** Families whose newest version is itself old, hidden by id, each with why. Still run if already chosen. */
  hidden?: Readonly<Record<string, string>>;
  /** Ids named by date, and the release number each one is ("mistral-small-2603" is Mistral Small 4). */
  dated?: Readonly<Record<string, number[]>>;
  /** Words its model names are known by in short lines ("Claude", "Gemini"). */
  families?: readonly string[];
  /** The models Athena uses when nothing is chosen. One maker has them. */
  defaults?: { think: string; everyday: string; careful: string };
  /** List prices, by model id. A model with no price counts at the dearest one here, "estimated high". */
  prices?: Readonly<Record<string, TokenPrice>>;
  /** $ per picture made, at the standard size and quality. */
  picturePrices?: Readonly<Record<string, number>>;
  /** Writing to its prompt cache costs this many times plain input. */
  cacheWrite?: number;
  /** Nothing to pay per call (a server the owner runs): AI spend counts its calls at $0. */
  free?: true;
}

/** What an AI source says about itself in its manifest. */
export interface AiMeta {
  /** It runs models of its own. */
  maker?: AiMaker;
  /** A gateway: the makers whose models it reaches, by source id. */
  carries?: readonly string[];
}

/** One model on one maker: { provider: "<maker's source id>", model: "<its id>" }. */
export interface AiModelRef {
  provider: string;
  model: string;
}

/**
 * A key or address an AI source refused when it was checked, with the status and words the settings page shows
 * (netlify/lib/source-settings.ts reads `status`, `message` and `problem`). Never 401: the app reads that as its own sign-in.
 */
export class AiSourceError extends Error {
  constructor(
    message: string,
    public status: number,
    readonly problem: "bad_key" | "unreachable" | "failed" = "failed",
  ) {
    super(message);
    this.name = "AiSourceError";
  }
}

/** One AI source as AI models lists it (GET /api/models `sources`). */
export interface AiSourceView {
  id: string;
  /** Set up and reaching its models now: a maker with the owner's key (or address), a gateway on this deploy. */
  ready: boolean;
  /** What its page last noted went wrong ("bad_key"), or null. */
  problem: string | null;
}
