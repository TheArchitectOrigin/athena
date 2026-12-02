// The built-in web search: Ask's own search tool, run by Claude whichever model answers (lib/llm/web.ts). No account
// or key. A search engine with its own API is a source of its own that provides "search.web" too.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "web-search",
  label: "Claude web search",
  tagline: "Built in, no account needed",
  icon: "globe",
  category: "other",
  order: 30_300,
  regions: "*",
  // Asked through Anthropic's API, which every Ask already reaches.
  hosts: [],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "builtin", auth: "none", via: "public", provides: ["search.web"] }],
  capabilities: { "search.web": { about: "Through Claude, whichever model answers", builtin: true, default: true } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "When Ask searches, the search goes to Anthropic, which looks it up and sends back the pages. With another company's model answering, only the search words go to Anthropic.",
});
