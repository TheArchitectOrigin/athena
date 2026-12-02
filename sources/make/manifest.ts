// Make: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "make",
  label: "Make",
  tagline: "Scenarios and their run history",
  icon: "loop",
  category: "automation",
  order: 450,
  regions: "*",
  hosts: [],
  url: "https://mcp.make.com/v2",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "environment_get",
    "scenario_list",
    "scenario_list_show",
    "scenario_folder_list",
    "scenario_get",
    "scenario_module_get",
    "scenario_execution_list",
    "scenario_execution_get",
  ],
  recipes: ["custom"],
  help: "Signs in with your Make account. Athena only reads scenarios and their runs. Needs a paid Make plan.",
});
