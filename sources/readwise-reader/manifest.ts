// Readwise Reader: Readwise's own hosted MCP server, for Ask to search what the owner saved to read. Read access only.
import { defineSource } from "../../lib/sources/types";
import { READWISE_MCP_SCOPE, READWISE_MCP_URL } from "../../lib/presets/reading-social";

export default defineSource({
  id: "readwise-reader",
  label: "Readwise Reader",
  tagline: "Search what you saved to read",
  icon: "library",
  category: "entertainment",
  order: 660,
  regions: "*",
  hosts: [],
  url: READWISE_MCP_URL,
  auth: "oauth",
  connections: [{ id: "mcp", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: READWISE_MCP_SCOPE,
  // Readwise's docs name its tools only in words: what its server marks read-only is allowed, and anything that tags, moves, edits or deletes is refused.
  readTools: [],
  // Ask only: the Life log reads highlights through Readwise (sources/readwise/).
  recipes: ["custom"],
  help: "Athena asks Readwise for read access only, so Ask can search the articles and documents you saved in Reader. It can't tag, move or delete anything.",
});
