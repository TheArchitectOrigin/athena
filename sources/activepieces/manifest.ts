// Activepieces: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "activepieces",
  label: "Activepieces",
  tagline: "Flows and their run history",
  icon: "loop",
  category: "automation",
  order: 460,
  regions: "*",
  hosts: [],
  url: "https://cloud.activepieces.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "ap_list_flows",
    "ap_flow_structure",
    "ap_read_step_settings",
    "ap_list_folders",
    "ap_list_connections",
    "ap_list_tables",
    "ap_find_records",
    "ap_list_runs",
  ],
  recipes: ["custom"],
  help: "Signs in with your Activepieces Cloud account. Athena only reads flows and their runs.",
});
