// OpenAI: GPT models and GPT Image pictures. Reached through Netlify AI Gateway with no setup; with the owner's own key
// on its page, they run on their OpenAI account instead (./server.ts).
import { defineSource } from "../../lib/sources/types";
import { models } from "./models";

export default defineSource({
  id: "openai",
  label: "OpenAI",
  tagline: "GPT models, with your own key",
  icon: "sparkle",
  category: "other",
  order: 30_200,
  regions: "*",
  hosts: ["api.openai.com"],
  account: false,
  url: "https://api.openai.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "OpenAI",
        protocol: "chat",
        dialect: { maxTokens: "max_completion_tokens", effort: "reasoning_effort", reasons: /^(o\d|gpt-5)/i },
        ids: /^(gpt-|o\d|chat-latest|codex)/,
        families: ["GPT"],
        pictures: { ids: /^gpt-image-/, via: "images" },
        hidden: { o3: "OpenAI's o3 reasoning model; GPT-5.5 and GPT-5.5 Pro succeed it." },
        ...models,
      },
    },
  },
  settings: [
    {
      id: "api_key",
      kind: "secret",
      label: "API key",
      help: "From platform.openai.com, under API keys. Without one, OpenAI's models run through Netlify AI Gateway.",
      placeholder: "Paste it here",
      shape: { test: /^sk-/, hint: "An OpenAI key starts with sk-. Copy all of it and paste it again." },
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Once you agree on AI models, the jobs you give OpenAI's models send OpenAI what they read to answer, money and health included when a job reads them.",
});
