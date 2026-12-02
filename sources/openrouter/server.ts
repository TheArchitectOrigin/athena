// OpenRouter's server half: with the owner's key, requests go to OpenRouter's chat completions. The key is checked
// against OpenRouter's own key endpoint, which costs nothing.
import { defineServer } from "../../netlify/lib/sources";
import { keyCheck, ownKey } from "../_shared/ai/maker";
import manifest from "./manifest";

const BASE = "https://openrouter.ai/api/v1";

export default defineServer(manifest, {
  settings: keyCheck("OpenRouter", (key, signal) => fetch(`${BASE}/key`, { headers: { authorization: `Bearer ${key}` }, signal })),
  capabilities: { ai: ownKey(BASE) },
});
