// Ollama's server half: requests go to the server's chat completions (its /v1), and its models are the ones it has
// pulled (/api/tags), read again every few minutes. The address is checked by reading them before it's kept.
import { AiSourceError } from "../../lib/capabilities/ai";
import { defineServer } from "../../netlify/lib/sources";
import type { OpenSettings } from "../../netlify/lib/source-settings";
import manifest from "./manifest";

const KEEP_MS = 5 * 60 * 1000;

/** The address as saved, without a trailing slash, or null when it isn't an http(s) one. */
function addressOf(s: OpenSettings): string | null {
  const raw = typeof s.values.address === "string" ? s.values.address.trim() : "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

const headersOf = (s: OpenSettings): Record<string, string> => (typeof s.values.api_key === "string" && s.values.api_key ? { authorization: `Bearer ${s.values.api_key}` } : {});

/** The models the server has pulled. */
async function tags(address: string, headers: Record<string, string>): Promise<string[]> {
  const res = await fetch(`${address}/api/tags`, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(5_000) });
  if (res.status === 401 || res.status === 403) throw new AiSourceError("Your Ollama server wants a key. Add it below.", 400, "bad_key");
  if (!res.ok) throw new AiSourceError(`Your Ollama server answered ${res.status}. Check the address.`, 502, "failed");
  const json = (await res.json().catch(() => null)) as { models?: Array<{ name?: unknown; model?: unknown }> } | null;
  return (json?.models ?? []).map((m) => (typeof m.model === "string" ? m.model : typeof m.name === "string" ? m.name : "")).filter(Boolean);
}

let kept: { address: string; at: number; ids: string[] } | null = null;

export default defineServer(manifest, {
  settings: {
    async check(next) {
      const address = addressOf(next);
      if (!address) throw new AiSourceError("That doesn't look like an address. It starts with https://", 400, "failed");
      let ids: string[];
      try {
        ids = await tags(address, headersOf(next));
      } catch (error) {
        if (error instanceof AiSourceError) throw error;
        throw new AiSourceError("Couldn't reach your Ollama server there. Check the address, and that it's reachable from the internet.", 502, "unreachable");
      }
      kept = { address, at: Date.now(), ids };
      return { values: { address }, state: { problem: null, checked_at: new Date().toISOString(), models: ids.length } };
    },
  },
  capabilities: {
    ai: {
      endpoint: (s) => {
        const address = addressOf(s);
        if (!address) return null;
        const key = headersOf(s).authorization?.slice("Bearer ".length);
        return { base: `${address}/v1`, ...(key ? { key } : {}) };
      },
      async models(s) {
        const address = addressOf(s);
        if (!address) return { list: { fetched_at: new Date().toISOString(), providers: {} }, source: "live" };
        const fresh = kept && kept.address === address && Date.now() - kept.at < KEEP_MS;
        if (!fresh) kept = { address, at: Date.now(), ids: await tags(address, headersOf(s)) };
        return { list: { fetched_at: new Date(kept!.at).toISOString(), providers: { [manifest.id]: { models: kept!.ids } } }, source: fresh ? "kept" : "live" };
      },
    },
  },
});
