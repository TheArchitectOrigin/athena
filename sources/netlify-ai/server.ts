// Netlify AI Gateway's server half: dictation through Gemini (./listen.ts), on any deploy with AI Gateway or a
// GEMINI_API_KEY, and the route to every maker it carries: each request goes with the key and address the gateway
// injected for that maker (./env.ts), and its list of models is the gateway's own (./models.ts).
import { defineServer } from "../../netlify/lib/sources";
import manifest from "./manifest";
import { credentials, GATEWAY_ENV } from "./env";
import { geminiReachable, transcribe } from "./listen";
import { gatewayList } from "./models";

export default defineServer(manifest, {
  available: geminiReachable,
  capabilities: {
    "voice.listen": {
      transcribe: (s, audio, mimeType) => transcribe(audio, mimeType, typeof s.values.words === "string" ? s.values.words : undefined),
    },
    ai: {
      endpoint: (_s, ref) => {
        const c = credentials(ref.provider);
        if (!c) return null;
        // The SDK reads its maker's variables itself, fresh for each client.
        return GATEWAY_ENV[ref.provider]?.sdk ? {} : { base: c.base, key: c.key };
      },
      models: () => gatewayList(),
    },
  },
});
