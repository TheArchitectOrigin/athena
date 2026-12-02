// Anthropic's server half: with the owner's key, Claude's requests go to Anthropic's own API (lib/llm builds the
// client). The key is checked by listing models before it's kept.
import { defineServer } from "../../netlify/lib/sources";
import { keyCheck, ownKey } from "../_shared/ai/maker";
import manifest from "./manifest";

const BASE = "https://api.anthropic.com";

export default defineServer(manifest, {
  settings: keyCheck("Anthropic", (key, signal) => fetch(`${BASE}/v1/models?limit=1`, { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" }, signal })),
  capabilities: { ai: ownKey(BASE) },
});
