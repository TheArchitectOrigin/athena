// Miro: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "miro",
  label: "Miro",
  tagline: "Boards and comments",
  icon: "pen",
  category: "design",
  order: 210,
  regions: "*",
  hosts: [],
  privateHosts: ["miro.com"],
  url: "https://mcp.miro.com/",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "board_search_boards",
    "board_show",
    "board_get_space",
    "canvas_search",
    "canvas_read_as_svg",
    "space_list",
    "space_list_boards",
    "space_list_children",
    "table_list_rows",
    "comment_list_comments",
    "user_who_am_i",
  ],
  recipes: ["custom"],
  help: "Signs in with your Miro account. You pick one team when you sign in.",
});
