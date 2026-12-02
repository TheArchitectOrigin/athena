// GitHub: its hosted MCP server. The work sync counts pull requests and reviews from its tools (`work` in server.ts).
import { defineSource } from "../../lib/sources/types";
import type { WorkInfo } from "../../lib/capabilities/work";

export default defineSource({
  id: "github",
  label: "GitHub",
  tagline: "Pull requests, commits and issues",
  icon: "folder",
  category: "engineering",
  order: 50,
  regions: "*",
  hosts: [],
  url: "https://api.githubcopilot.com/mcp/",
  auth: "token",
  altAuth: ["oauth"],
  connections: [
    { id: "token", auth: "token", via: "mcp", provides: ["work"] },
    { id: "oauth", auth: "oauth", via: "mcp", provides: ["work"] },
  ],
  capabilities: { work: { kinds: ["code-reviews"] } satisfies WorkInfo },
  scope: "",
  readTools: [
    "get_me",
    "list_pull_requests",
    "pull_request_read",
    "search_pull_requests",
    "list_commits",
    "get_commit",
    "list_issues",
    "issue_read",
    "search_issues",
    "list_branches",
  ],
  recipes: ["work-activity", "work-sync", "custom"],
  ask: { tools: ["search_issues", "search_pull_requests", "issue_read", "pull_request_read"] },
  help: "GitHub's hosted MCP server. Paste a fine-grained personal access token with read-only access to the repositories you want collected.",
  app: { keyGuide: { steps: [{ title: "Make a fine-grained token", sub: "Pick the repositories, then give Contents, Issues, Pull requests and Metadata read-only access.", open: "https://github.com/settings/personal-access-tokens/new" }] }, keyShape: { test: /^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/, hint: "GitHub keys start with github_pat_." }, trigger: { label: "GitHub", kind: "pull-request", when: "a GitHub pull request comes in", order: 3 } },
});
