// Whereby: its call links. A link on one of its `calls` hosts is a meeting's join link (lib/call-links.ts).
// No account, and Athena never contacts Whereby.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "whereby",
  label: "Whereby",
  tagline: "Call links",
  icon: "note",
  category: "meetings",
  order: 30_040,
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
  calls: ["whereby.com"],
  app: { noMark: true },
  help: "Athena finds Whereby links in calendar events. It never contacts Whereby.",
});
