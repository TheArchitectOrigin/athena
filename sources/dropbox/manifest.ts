// Dropbox: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "dropbox",
  label: "Dropbox",
  tagline: "Search and read your files",
  icon: "folder",
  category: "docs",
  order: 340,
  regions: "*",
  hosts: [],
  privateHosts: ["dropbox.com"],
  url: "https://mcp.dropbox.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "account_info.read files.metadata.read files.content.read sharing.read",
  needsOwnClient: true,
  readTools: ["Search", "ListFolder", "GetFileMetadata", "GetFileContent", "GetMarkdown", "GetTranscript", "ListFileRevisions", "ListSharedLinks", "GetSharedLinkMetadata", "WhoAmI"],
  recipes: ["custom"],
  help:
    "Dropbox doesn't let new apps register themselves, so you make one. In the Dropbox App Console, create an app with Scoped access and Full Dropbox, tick the four .read permissions, add the redirect URI above, then paste its app key and secret.",
});
