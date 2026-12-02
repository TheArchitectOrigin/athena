// Microsoft Teams: its call links. A link on one of its `calls` hosts is a meeting's join link (lib/call-links.ts).
// No account, and Athena never contacts Microsoft Teams.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "microsoft-teams",
  label: "Microsoft Teams",
  tagline: "Call links",
  icon: "note",
  category: "meetings",
  order: 30_010,
  regions: "*",
  hosts: [],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "links", auth: "none", via: "public", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [],
  recipes: [],
  calls: ["teams.microsoft.com", "teams.live.com"],
  privateHosts: ["teams.microsoft.com"],
  app: { noMark: true },
  help: "Athena finds Microsoft Teams links in calendar events. It never contacts Microsoft Teams.",
});
