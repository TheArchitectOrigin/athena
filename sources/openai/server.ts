// OpenAI's server half: with the owner's key, requests go to OpenAI's own API. The key is checked by listing models.
import { defineServer } from "../../netlify/lib/sources";
import { keyCheck, ownKey } from "../_shared/ai/maker";
import manifest from "./manifest";

const BASE = "https://api.openai.com/v1";

export default defineServer(manifest, {
  settings: keyCheck("OpenAI", (key, signal) => fetch(`${BASE}/models`, { headers: { authorization: `Bearer ${key}` }, signal })),
  capabilities: { ai: ownKey(BASE) },
});
