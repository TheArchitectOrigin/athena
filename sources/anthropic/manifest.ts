// Anthropic: Claude, Athena's default models. Reached through Netlify AI Gateway with no setup; with the owner's own
// key on its page, Claude runs on their Anthropic account instead (./server.ts).
import { defineSource } from "../../lib/sources/types";
import { models } from "./models";

export default defineSource({
  id: "anthropic",
  label: "Anthropic",
  tagline: "Claude, with your own key",
  icon: "sparkle",
  category: "other",
  order: 30_100,
  regions: "*",
  hosts: ["api.anthropic.com"],
  account: false,
  url: "https://api.anthropic.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "Anthropic",
        protocol: "messages",
        agreement: false,
        web: "native",
        toolSearch: true,
        unlisted: { tools: true, vision: true },
        ids: /^claude-/,
        families: ["Claude"],
        defaults: { think: "claude-sonnet-5-5", everyday: "claude-haiku-5-5", careful: "claude-sonnet-5-5" },
        cacheWrite: 1.25,
        ...models,
      },
    },
  },
  settings: [
    {
      id: "api_key",
      kind: "secret",
      label: "API key",
      help: "From the Claude Console, under API keys. Without one, Claude runs through Netlify AI Gateway.",
      placeholder: "Paste it here",
      shape: { test: /^sk-ant-/, hint: "An Anthropic key starts with sk-ant-. Copy all of it and paste it again." },
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Ask and Athena's background work send Anthropic what they read to answer: your questions, notes, records and files, and money and health when a job reads them.",
});
