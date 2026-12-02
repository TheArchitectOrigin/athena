// Atlassian: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

/** Atlassian's read and search permissions (Jira, Confluence, Rovo search). */
const ATLASSIAN_READ_SCOPE = [
  "read:me",
  "read:account",
  "offline_access",
  "read:jira:agent-interface",
  "search:jira:agent-interface",
  "read:confluence:agent-interface",
  "search:confluence:agent-interface",
  "search:rovo:agent-interface",
  "read:all:twg",
].join(" ");

export default defineSource({
  id: "atlassian",
  label: "Atlassian",
  tagline: "Jira issues and Confluence pages",
  icon: "project",
  category: "projects",
  order: 70,
  regions: "*",
  hosts: [],
  privateHosts: ["atlassian.net"],
  url: "https://mcp.atlassian.com/v2/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: ATLASSIAN_READ_SCOPE,
  readTools: [
    "atlassianUserInfo",
    "getAccessibleAtlassianResources",
    "discover",
    "getJiraIssue",
    "searchJiraIssuesUsingJql",
    "getConfluenceContent",
    "searchConfluence",
    "search",
    "getTeamworkGraphContext",
    "getTeamworkGraphObject",
    "getPeopleInfo",
    "getWorkPortfolio",
    "getWorkActivity",
    "getCollaborators",
  ],
  recipes: ["work-activity", "custom"],
  help: "Signs in with your Atlassian account. Athena asks for read-only access to Jira and Confluence.",
});
