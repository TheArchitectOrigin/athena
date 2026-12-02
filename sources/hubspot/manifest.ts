// HubSpot: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "hubspot",
  label: "HubSpot",
  tagline: "Contacts, companies and deals",
  icon: "people",
  category: "sales-support",
  order: 380,
  regions: "*",
  hosts: [],
  url: "https://mcp.hubspot.com/",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  needsOwnClient: true,
  readTools: [
    "get_user_details",
    "get_organization_details",
    "discover_hubspot_schema",
    "search_crm_objects",
    "get_crm_objects",
    "query_crm_data",
    "search_properties",
    "get_properties",
    "search_owners",
    "search_conversations",
    "get_conversation_channel_metadata",
  ],
  recipes: ["work-activity", "custom"],
  help:
    "HubSpot doesn't let apps register themselves, so you make one. In HubSpot, go to Development, then MCP Connectors, create a connector with the redirect URI above, then paste its client ID and secret.",
});
