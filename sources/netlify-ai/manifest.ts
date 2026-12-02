// Netlify AI Gateway: built in, with no account or key. It reaches the AI makers it carries (their models are listed on
// AI models, and run through it until the owner adds a maker's own key on its page), and it's the built-in listening
// source: it writes down dictation and spoken questions with Gemini (./listen.ts). It can't listen live, so Talk needs
// another source.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "netlify-ai",
  label: "Netlify AI Gateway",
  tagline: "Built in, no account needed",
  icon: "sparkle",
  category: "other",
  order: 30_000,
  regions: "*",
  hosts: ["api.netlify.com", "api.anthropic.com", "api.openai.com", "api.llama.com", "openrouter.ai", "generativelanguage.googleapis.com"],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "gateway", auth: "none", via: "public", provides: ["voice.listen", "ai"] }],
  capabilities: {
    "voice.listen": { model: "Gemini 3.5 Flash", default: true },
    ai: { carries: ["anthropic", "openai", "gemini", "meta", "openrouter"] },
  },
  settings: [
    {
      id: "words",
      kind: "text",
      label: "Spellings",
      help: "Names and terms it might get wrong, like Priya or Kubernetes, separated by commas. They go with each recording.",
      placeholder: "Add names and terms",
      max: 500,
      required: false,
    },
  ],
  scope: "",
  readTools: [],
  recipes: [],
  help: "Your recording goes to Google's Gemini through your site's AI Gateway to be written down. It counts towards AI spend. Neither the audio nor the text is kept there. Ask and background work also reach the models you pick on AI models through it, unless you've added that company's own key.",
});
