/**
 * What each model costs, as published, in US dollars. The gateway
 * reports tokens, not money, so Athena's spend is tokens times these prices.
 *
 * Token prices are per million tokens: [input, output, cached input, audio input]. They are the providers' list
 * prices as OpenRouter publishes them (openrouter.ai/api/v1/models), joined to the models the gateway lists
 * (api.netlify.com/api/v1/ai-gateway/providers), checked 17 Nov 2026. Anthropic's match its own price list.
 * Picture prices are per picture made, at the provider's standard size and quality.
 *
 * A model with no price here counts at the dearest known price from the same company and is marked "estimated
 * high" wherever spend shows: better to stop early than to run past the budget.
 *
 * The prices themselves are in each AI maker's manifest (lib/capabilities/ai.ts `prices`, `picturePrices`).
 *
 * Pure: imported by the server and its tests. Keep it free of the database and the environment.
 */
import type { TokenPrice } from "./capabilities/ai";
import { defaultModels, makerOf, makerOfModel, makers } from "./capabilities/ai-registry";

export type { TokenPrice };

/** Every provider Athena pays for: each AI maker by its source id, and TypeSafe's Jev. */
export type PricedProvider = string;

export const CHECKED = "2026-11-17";

/** Jev, through the gateway but not a maker you choose: $0.04 per million input tokens and nothing for output (lib/jev.ts). */
const JEV = "typesafe";
const JEV_PRICES: Readonly<Record<string, TokenPrice>> = { jev: [0.04, 0, null] };

/** Token prices by provider: each maker's manifest (`prices`), and Jev's. */
export const TOKEN_PRICES: Readonly<Record<PricedProvider, Readonly<Record<string, TokenPrice>>>> = {
  ...Object.fromEntries(makers().map((m) => [m.id, m.capabilities.ai!.maker!.prices ?? {}])),
  [JEV]: JEV_PRICES,
};

/** $ per picture made, by provider: each maker's manifest (`picturePrices`). */
export const PICTURE_PRICES: Readonly<Record<PricedProvider, Readonly<Record<string, number>>>> = Object.fromEntries(
  makers()
    .filter((m) => m.capabilities.ai!.maker!.picturePrices)
    .map((m) => [m.id, m.capabilities.ai!.maker!.picturePrices!]),
);

/** One provider's token prices, read from its manifest each time (a maker added later counts too). */
const tokensOf = (provider: PricedProvider): Readonly<Record<string, TokenPrice>> => (provider === JEV ? JEV_PRICES : (makerOf(provider)?.prices ?? {}));
const picturesOf = (provider: PricedProvider): Readonly<Record<string, number>> => makerOf(provider)?.picturePrices ?? {};

/** A model's price, and whether it was known or put at the dearest from the same company. */
export interface Priced<T> {
  price: T;
  estimated: boolean;
}

/** A dated id ("gpt-5-2025-08-07", "claude-haiku-4-5-20251001") priced as the model it dates. */
const undated = (model: string): string => model.replace(/-\d{4}-\d{2}-\d{2}$/, "").replace(/-\d{8}$/, "");

/** The most a known model of this company costs, per part: the "estimated high" stand-in. */
function dearestTokens(provider: PricedProvider): TokenPrice {
  const all = Object.values(tokensOf(provider));
  if (!all.length) return provider === defaultModels().think.provider ? [0, 0, null] : dearestTokens(defaultModels().think.provider);
  const max = (i: 0 | 1) => Math.max(...all.map((p) => p[i]));
  const cached = all.map((p) => p[2]).filter((c): c is number => c !== null);
  const audio = all.map((p) => p[3] ?? 0);
  return [max(0), max(1), cached.length ? Math.max(...cached) : null, Math.max(...audio) || undefined];
}

export function tokenPrice(provider: PricedProvider, model: string): Priced<TokenPrice> {
  if (makerOf(provider)?.free) return { price: [0, 0, null], estimated: false };
  const table = tokensOf(provider);
  const known = table[model] ?? table[undated(model)];
  return known ? { price: known, estimated: false } : { price: dearestTokens(provider), estimated: true };
}

export function picturePrice(provider: PricedProvider, model: string): Priced<number> {
  const table = picturesOf(provider);
  const known = table[model] ?? table[undated(model)];
  if (known !== undefined) return { price: known, estimated: false };
  const all = Object.values(table);
  const any = makers().flatMap((m) => Object.values(picturesOf(m.id)));
  return { price: Math.max(...(all.length ? all : any)), estimated: true };
}

/**
 * Which provider a model id belongs to, for a call that only knows the id (lib/ai.ts sees `params.model`): the maker
 * whose `ids` match it (their ids don't overlap), else Jev's, else the default maker.
 */
export function providerOf(model: string): PricedProvider {
  if (model === "jev") return JEV;
  return makerOfModel(model);
}

/** Tokens as a reply reports them (Anthropic's shape, which lib/llm keeps for every provider). */
export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  /** Audio sent in (lib/voice.ts), priced at the model's audio rate where it has one. */
  audio_input_tokens?: number | null;
}


/** What one call cost, in dollars. */
export function tokenCost(provider: PricedProvider, model: string, usage: TokenUsage): Priced<number> {
  const { price, estimated } = tokenPrice(provider, model);
  const [input, output, cached, audio] = price;
  const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  const usd =
    (n(usage.input_tokens) * input +
      n(usage.output_tokens) * output +
      n(usage.cache_read_input_tokens) * (cached ?? input) +
      n(usage.cache_creation_input_tokens) * input * (makerOf(provider)?.cacheWrite ?? 1) +
      n(usage.audio_input_tokens) * (audio ?? input)) /
    1_000_000;
  return { price: usd, estimated };
}
