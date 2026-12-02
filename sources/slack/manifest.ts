// Slack: its MCP server, read through the tools the owner switches on, and a chat service for handles and drafts.
import { defineSource } from "../../lib/sources/types";
import { slackChat, slackDrafts } from "./chat";

export default defineSource({
  id: "slack",
  label: "Slack",
  tagline: "Search channels and read threads",
  icon: "inbox",
  category: "chat",
  order: 40,
  regions: "*",
  hosts: [],
  privateHosts: ["slack.com"],
  url: "https://mcp.slack.com/mcp",
  auth: "oauth",
  // People's Slack handles, and drafts for the owner to send in Slack themselves (lib/capabilities/chat.ts).
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: ["chat", "chat.drafts"] }],
  capabilities: { chat: slackChat, "chat.drafts": slackDrafts },
  scope: "",
  readTools: [
    "slack_search_public",
    "slack_search_public_and_private",
    "slack_read_channel",
    "slack_read_thread",
    "slack_search_channels",
    "slack_search_users",
    "slack_read_user_profile",
    "slack_list_user_channels",
    "slack_read_canvas",
  ],
  recipes: ["work-activity", "custom"],
  ask: { tools: ["slack_search_public_and_private", "slack_search_public", "slack_read_thread", "slack_read_channel"], kind: "message" },
  help: "Slack's hosted MCP server. If your workspace requires a registered Slack app, add its client ID and secret under “Your own sign-in client”.",
  app: { trigger: { label: "Slack", kind: "message", when: "a Slack message arrives", order: 4 } },
});
