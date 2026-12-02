// A made-up AI maker, declared only for tests: Kestrel, which speaks chat completions at kestrel.example.com with a key
// its server half holds. Nothing in core names it; useTestAiServers adds it to the registry, and `answering` stands in
// for its API on fetch. Used by lib/capabilities/ai.test.ts and lib/ai-sources.db.test.ts.
import { defineSource, type SourceManifest } from "../sources/types";
import { defineServer, type SourceServer } from "../../netlify/lib/sources";
import { useTestAiServers } from "./ai.server";

export const KESTREL_BASE = "https://kestrel.example.com/v1";

const manifest = defineSource({
  id: "kestrel-ai",
  label: "Kestrel",
  tagline: "A made-up AI maker",
  icon: "sparkle",
  category: "other",
  order: 31_000,
  regions: "*",
  hosts: ["kestrel.example.com"],
  account: false,
  url: "https://kestrel.example.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "Kestrel",
        protocol: "chat",
        dialect: { maxTokens: "max_completion_tokens" },
        ids: /^kestrel-/,
        models: [
          { id: "kestrel-1", name: "Kestrel 1", blurb: "Quick, and good with tools.", speed: "quick", cost: 1 },
          { id: "kestrel-paint", name: "Kestrel Paint", images: true, tools: false },
        ],
        prices: { "kestrel-1": [0.5, 2, null] },
      },
    },
  },
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "A made-up maker for tests.",
});
export const kestrel: SourceManifest = manifest;

export const kestrelServer: SourceServer = defineServer(manifest, {
  capabilities: { ai: { endpoint: () => ({ base: KESTREL_BASE, key: "kestrel-test-key" }) } },
});

/** Add Kestrel to the registry for this test file; call the result to take it out again. */
export function addKestrel(): () => void {
  useTestAiServers([{ manifest: kestrel, server: kestrelServer }]);
  return () => useTestAiServers([]);
}

/** What Kestrel was sent, and its API on fetch answering `text` to each chat completion. Restore with the result's `restore`. */
export function answering(text: string): { seen: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }>; restore: () => void } {
  const real = globalThis.fetch;
  const seen: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(KESTREL_BASE)) return real(input as never, init);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    seen.push({ url, headers, body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(
      JSON.stringify({ id: "k-1", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 4 } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  return { seen, restore: () => (globalThis.fetch = real) };
}
