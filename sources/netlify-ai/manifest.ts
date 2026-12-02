// Netlify AI Gateway: the built-in listening source, with no account or key. It writes down dictation and spoken
// questions with Gemini through the gateway the deploy already has (./listen.ts). It can't listen live, so Talk needs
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
  hosts: [],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "gateway", auth: "none", via: "public", provides: ["voice.listen"] }],
  capabilities: { "voice.listen": { model: "Gemini 3.5 Flash", default: true } },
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
  help: "Your recording goes to Google's Gemini through your site's AI Gateway to be written down. It counts towards AI spend. Neither the audio nor the text is kept there.",
});
