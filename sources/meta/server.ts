// Meta's server half: with the owner's key, requests go to the Llama API's chat completions. The key is checked by
// listing models.
import { defineServer } from "../../netlify/lib/sources";
import { keyCheck, ownKey } from "../_shared/ai/maker";
import manifest from "./manifest";

const BASE = "https://api.llama.com/compat/v1";

export default defineServer(manifest, {
  settings: keyCheck("Meta", (key, signal) => fetch(`${BASE}/models`, { headers: { authorization: `Bearer ${key}` }, signal })),
  capabilities: { ai: ownKey(BASE) },
});
