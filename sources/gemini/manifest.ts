// Google's Gemini: Gemini models and Nano Banana pictures. Reached through Netlify AI Gateway with no setup; with the
// owner's own key on its page, they run on their Google account instead (./server.ts).
import { defineSource } from "../../lib/sources/types";
import { models } from "./models";

export default defineSource({
  id: "gemini",
  label: "Google Gemini",
  tagline: "Gemini models, with your own key",
  icon: "sparkle",
  category: "other",
  order: 30_300,
  regions: "*",
  hosts: ["generativelanguage.googleapis.com"],
  account: false,
  url: "https://generativelanguage.googleapis.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "Google",
        protocol: "generate",
        ids: /^gemini-/,
        families: ["Gemini"],
        pictures: { ids: /-image(-|$)|nano-banana/, changes: true, via: "generate" },
        ...models,
      },
    },
  },
  settings: [
    {
      id: "api_key",
      kind: "secret",
      label: "API key",
      help: "From Google AI Studio, under Get API key. Without one, Gemini runs through Netlify AI Gateway.",
      placeholder: "Paste it here",
      shape: { test: /^AIza/, hint: "A Gemini key starts with AIza. Copy all of it and paste it again." },
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Once you agree on AI models, the jobs you give Gemini send Google what they read to answer, money and health included when a job reads them.",
});
