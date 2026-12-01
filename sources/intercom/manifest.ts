// Intercom: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "intercom",
  label: "Intercom",
  tagline: "Customer conversations and help articles",
  icon: "chat",
  category: "sales-support",
  order: 410,
  regions: "*",
  hosts: [],
  url: "https://mcp.intercom.com/mcp",
  auth: "token",
  connections: [{ id: "token", auth: "token", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "search",
    "fetch",
    "search_conversations",
    "get_conversation",
    "search_contacts",
    "get_contact",
    "list_companies",
    "get_company",
    "list_articles",
    "search_articles",
    "get_article",
  ],
  recipes: ["work-activity", "custom"],
  help: "Paste an access token from Intercom's Developer Hub (your app, then Authentication). EU workspace? Add it as Other MCP server with https://mcp.eu.intercom.com/mcp.",
});
