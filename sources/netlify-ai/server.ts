// Netlify AI Gateway's server half: dictation through Gemini (./listen.ts), on any deploy with AI Gateway or a
// GEMINI_API_KEY.
import { defineServer } from "../../netlify/lib/sources";
import manifest from "./manifest";
import { geminiReachable, transcribe } from "./listen";

export default defineServer(manifest, {
  available: geminiReachable,
  capabilities: {
    "voice.listen": {
      transcribe: (s, audio, mimeType) => transcribe(audio, mimeType, typeof s.values.words === "string" ? s.values.words : undefined),
    },
  },
});
