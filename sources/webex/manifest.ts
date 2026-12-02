// Webex: its call links. A link on one of its `calls` hosts is a meeting's join link (lib/call-links.ts).
// No account, and Athena never contacts Webex.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "webex",
  label: "Webex",
  tagline: "Call links",
  icon: "note",
  category: "meetings",
  order: 30_030,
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
  calls: ["webex.com"],
  app: { noMark: true },
  help: "Athena finds Webex links in calendar events. It never contacts Webex.",
});
