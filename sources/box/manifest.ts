// Box: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "box",
  label: "Box",
  tagline: "Files and folders",
  icon: "folder",
  category: "docs",
  order: 350,
  regions: "*",
  hosts: [],
  url: "https://mcp.box.com",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  needsOwnClient: true,
  readTools: [
    "who_am_i",
    "search_files_keyword",
    "search_files_metadata",
    "search_folders_by_name",
    "list_folder_content_by_folder_id",
    "get_folder_details",
    "get_file_details",
    "get_file_content",
    "list_file_comments",
    "list_tasks",
    "list_hubs",
    "get_hub_details",
    "get_hub_items",
  ],
  recipes: ["custom"],
  help:
    "In the Box Admin Console, open Integrations, then Box MCP server, then Configure. Add credentials with the redirect URI above, then paste the client ID and secret. Box has no read-only option, so Athena only turns on its reading tools.",
});
