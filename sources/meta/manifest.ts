// Meta: its Muse and Llama models through the Llama API. Reached through Netlify AI Gateway with no setup; with the
// owner's own key on its page, they run on their Llama API account instead (./server.ts).
import { defineSource } from "../../lib/sources/types";
import { models } from "./models";

export default defineSource({
  id: "meta",
  label: "Meta",
  tagline: "Meta's models, with your own key",
  icon: "sparkle",
  category: "other",
  order: 30_400,
  regions: "*",
  hosts: ["api.llama.com"],
  account: false,
  url: "https://api.llama.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "Meta",
        protocol: "chat",
        ids: /^(muse-|llama)/,
        families: ["Llama"],
        ...models,
      },
    },
  },
  settings: [
    {
      id: "api_key",
      kind: "secret",
      label: "API key",
      help: "From the Llama API dashboard, under API keys. Without one, Meta's models run through Netlify AI Gateway.",
      placeholder: "Paste it here",
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Once you agree on AI models, the jobs you give Meta's models send Meta what they read to answer, money and health included when a job reads them.",
});
