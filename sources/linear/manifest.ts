// Linear: its hosted MCP server. The work sync counts issues from its tools (`work` in server.ts).
import { defineSource } from "../../lib/sources/types";
import type { WorkInfo } from "../../lib/capabilities/work";

export default defineSource({
  id: "linear",
  label: "Linear",
  tagline: "Issues, projects and cycles",
  icon: "project",
  category: "projects",
  order: 30,
  regions: "*",
  hosts: [],
  url: "https://mcp.linear.app/mcp",
  auth: "oauth",
  altAuth: ["token"],
  connections: [
    { id: "oauth", auth: "oauth", via: "mcp", provides: ["work"] },
    { id: "token", auth: "token", via: "mcp", provides: ["work"] },
  ],
  capabilities: { work: { kinds: ["issues"] } satisfies WorkInfo },
  scope: "",
  readTools: [
    "list_issues",
    "get_issue",
    "list_comments",
    "list_projects",
    "get_project",
    "list_teams",
    "get_team",
    "list_users",
    "get_user",
    "list_cycles",
    "list_documents",
    "get_document",
    "list_issue_statuses",
    "list_issue_labels",
    "list_milestones",
    "get_milestone",
  ],
  recipes: ["work-activity", "work-sync", "custom"],
  ask: { tools: ["list_issues", "get_issue", "list_comments", "list_documents", "get_document"] },
  help: "Signs in with your Linear account. You can paste a personal API key instead.",
});
