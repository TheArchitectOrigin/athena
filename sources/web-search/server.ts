// The built-in web search's server half: nothing to call here. Ask's own search tool does the searching
// (lib/llm/web.ts).
import { defineServer } from "../../netlify/lib/sources";
import manifest from "./manifest";

export default defineServer(manifest, { capabilities: { "search.web": { builtin: true } } });
