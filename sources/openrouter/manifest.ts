// OpenRouter: other makers' models behind one key. Reached through Netlify AI Gateway with no setup; with the owner's
// own key on its page, requests go on their OpenRouter account instead (./server.ts). Its ids carry the maker in front
// ("deepseek/deepseek-v4-pro"), and only well-known makers are offered (`makers`).
import { defineSource } from "../../lib/sources/types";
import { models } from "./models";

export default defineSource({
  id: "openrouter",
  label: "OpenRouter",
  tagline: "Many makers' models, one key",
  icon: "sparkle",
  category: "other",
  order: 30_500,
  regions: "*",
  hosts: ["openrouter.ai"],
  account: false,
  url: "https://openrouter.ai",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "OpenRouter",
        protocol: "chat",
        dialect: { effort: "reasoning" },
        passesOn: "OpenRouter passes each request on to the company that runs the model, so that company gets it too.",
        ids: /\//,
        /**
         * Well-known makers only: DeepSeek, Qwen, Mistral, Moonshot's Kimi, Google's Gemma, Cohere, Meta's Llama, xAI's
         * Grok, Z.ai's GLM, MiniMax and OpenAI's open-weight gpt-oss: large labs whose models are widely used with
         * tools. Gemini, GPT and Meta's Muse have sources of their own, so not again here.
         */
        makers: {
          deepseek: null,
          qwen: null,
          mistralai: null,
          moonshotai: null,
          google: /^gemma-/,
          cohere: null,
          "meta-llama": null,
          "x-ai": null,
          "z-ai": null,
          minimax: null,
          openai: /^gpt-oss-/,
        },
        // The gateway gives no release dates, so each is one the list itself shows a newer model for.
        hidden: {
          "mistralai/mistral-nemo": "An older Mistral line; Mistral Small 4 and Ministral 14B are listed.",
          "mistralai/mixtral-8x22b-instruct": "An older Mistral line; Mistral Large 4 and Medium 3.5 are listed.",
          "z-ai/glm-4.5-air": "GLM 5.3 and GLM 5.3 Flash are listed.",
          "qwen/qwen3-next-80b-a3b-instruct": "A Qwen3 trial; Qwen3.8 and Qwen3.6 are listed.",
          "qwen/qwen3-235b-a22b-thinking-2507": "Qwen3 from July 2025 (the 2507 in its id); Qwen3.8 is listed.",
          "deepseek/deepseek-r1-0528": "DeepSeek R1 from May 2025 (the 0528 in its id); DeepSeek V4 Pro is listed.",
          "moonshotai/kimi-k2-thinking": "Kimi K2's thinking build; Kimi K3 and K2.6 are listed.",
          // Alone in their line and old by their ids or age, hidden although nothing newer in the line is listed.
          "mistralai/mistral-saba": "An early regional Mistral model; Mistral Small 4 and Large 4 are listed.",
          "mistralai/codestral-2508": "Codestral from August 2025 (the 2508 in its id).",
          "mistralai/voxtral-small-24b-2507": "Voxtral Small from July 2025 (the 2507 in its id).",
        },
        dated: {
          "mistralai/mistral-large-2407": [2],
          "mistralai/mistral-large-2512": [3],
          "mistralai/mistral-small-24b-instruct-2501": [3],
          "mistralai/mistral-small-2603": [4],
        },
        ...models,
      },
    },
  },
  settings: [
    {
      id: "api_key",
      kind: "secret",
      label: "API key",
      help: "From openrouter.ai, under Keys. Without one, OpenRouter's models run through Netlify AI Gateway.",
      placeholder: "Paste it here",
      shape: { test: /^sk-or-/, hint: "An OpenRouter key starts with sk-or-. Copy all of it and paste it again." },
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Once you agree on AI models, the jobs you give OpenRouter's models send OpenRouter what they read to answer, and it passes them on to the company that runs the model.",
});
