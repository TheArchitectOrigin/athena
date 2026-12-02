// Buildkite: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "buildkite",
  label: "Buildkite",
  tagline: "Pipelines and builds",
  icon: "loop",
  category: "engineering",
  order: 190,
  regions: "*",
  hosts: [],
  // /mcp/readonly hides write tools, and the token it issues can only read.
  url: "https://mcp.buildkite.com/mcp/readonly",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "current_user",
    "list_pipelines",
    "get_pipeline",
    "list_builds",
    "get_build",
    "get_build_failure_summary",
    "compare_builds",
    "list_jobs",
    "get_job",
    "list_annotations",
    "list_artifacts_for_build",
    "get_failed_executions",
  ],
  recipes: ["custom"],
  help: "Signs in with your Buildkite account. Pick your organisation when asked. Athena connects in read-only mode.",
});
