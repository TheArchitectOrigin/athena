// Trello: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

/** Trello's read permissions; no write:… scope, so cards can't be changed. */
const TRELLO_READ_SCOPE = [
  "offline_access",
  "read:me",
  "read:account",
  "read:board:trello",
  "read:organization:trello",
  "read:member:trello",
  "read:member.inbox:trello",
  "read:member.planner:trello",
].join(" ");

export default defineSource({
  id: "trello",
  label: "Trello",
  tagline: "Boards, lists and cards",
  icon: "project",
  category: "projects",
  order: 110,
  regions: "*",
  hosts: [],
  privateHosts: ["trello.com"],
  url: "https://mcp.trello.com/v1",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: TRELLO_READ_SCOPE,
  readTools: [
    "trelloSearch",
    "trelloReadMember",
    "trelloReadBoard",
    "trelloReadList",
    "trelloReadCard",
    "trelloReadChecklist",
    "trelloReadInbox",
    "trelloReadPlanner",
  ],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Atlassian account. Athena asks for read-only access to your boards.",
});
