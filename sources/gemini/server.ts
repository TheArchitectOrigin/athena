// Gemini's server half: with the owner's key, requests go to Google's own API. The key is checked by listing models.
import { defineServer } from "../../netlify/lib/sources";
import { keyCheck, ownKey } from "../_shared/ai/maker";
import manifest from "./manifest";

const BASE = "https://generativelanguage.googleapis.com";

export default defineServer(manifest, {
  settings: keyCheck("Google", (key, signal) => fetch(`${BASE}/v1beta/models?pageSize=1`, { headers: { "x-goog-api-key": key }, signal })),
  capabilities: { ai: ownKey(BASE) },
});
