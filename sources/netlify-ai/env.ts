// Where the gateway puts each maker's key and address on this deploy. Netlify injects them when AI Gateway is on; an
// owner may also set a maker's key here themselves, which then goes to that maker's own address (`fallback`). Read on
// every call: the platform rewrites them while a process lives (lib/ai.ts).

export function env(name: string): string | undefined {
  return (globalThis as { Netlify?: { env: { get(k: string): string | undefined } } }).Netlify?.env.get(name) ?? process.env[name];
}

/** Each carried maker's variables, by its source id. Anthropic's are read by its SDK itself (`sdk`). */
export const GATEWAY_ENV: Readonly<Record<string, { key: string[]; base: string; fallback: string; sdk?: true }>> = {
  anthropic: { key: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"], base: "ANTHROPIC_BASE_URL", fallback: "https://api.anthropic.com", sdk: true },
  openai: { key: ["OPENAI_API_KEY"], base: "OPENAI_BASE_URL", fallback: "https://api.openai.com/v1" },
  meta: { key: ["META_API_KEY"], base: "META_BASE_URL", fallback: "https://api.llama.com/compat/v1" },
  openrouter: { key: ["OPENROUTER_API_KEY"], base: "OPENROUTER_BASE_URL", fallback: "https://openrouter.ai/api/v1" },
  gemini: { key: ["GEMINI_API_KEY", "GOOGLE_API_KEY"], base: "GOOGLE_GEMINI_BASE_URL", fallback: "https://generativelanguage.googleapis.com" },
};

/** A maker's key and address on this deploy as they are now, or null when it has none. */
export function credentials(maker: string): { key: string; base: string } | null {
  const e = GATEWAY_ENV[maker];
  if (!e) return null;
  const key = e.key.map(env).find(Boolean);
  if (!key && !(e.sdk && env(e.base))) return null;
  return { key: key ?? "", base: (env(e.base) || e.fallback).replace(/\/+$/, "") };
}
