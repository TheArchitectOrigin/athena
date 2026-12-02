// Readwise Reader: Readwise's own hosted MCP server, for Ask to search what the owner saved to read. Read access only.
import { defineSource } from "../../lib/sources/types";

/** Readwise's own hosted MCP server: Reader documents and highlights, signed in with OAuth (Athena registers itself). */
export const READWISE_MCP_URL = "https://mcp2.readwise.io/mcp";
/** Of Readwise's openid, read and write: read only, so its tools that tag, move or delete are refused by Readwise too. */
export const READWISE_MCP_SCOPE = "read";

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
