// Netlify: its MCP server, read through the tools the owner switches on.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "netlify",
  label: "Netlify",
  tagline: "Projects and deploys",
  icon: "cloud",
  category: "engineering",
  order: 150,
  regions: "*",
  hosts: [],
  privateHosts: ["netlify.app"],
  url: "https://mcp.netlify.com/mcp",
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "mcp", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [
    "netlify-user-services-reader",
    "netlify-team-services-reader",
    "netlify-project-services-reader",
    "netlify-deploy-services-reader",
    "netlify-extension-services-reader",
    "netlify-observability-services-reader",
  ],
  recipes: ["custom"],
  help: "Signs in with your Netlify account.",
});
