// Google Meet: its call links. A link on one of its `calls` hosts is a meeting's join link (lib/call-links.ts).
// No account, and Athena never contacts Google Meet.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "google-meet",
  label: "Google Meet",
  tagline: "Call links",
  icon: "note",
  category: "meetings",
  order: 30_000,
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
  calls: ["meet.google.com"],
  privateHosts: ["meet.google.com"],
  app: { noMark: true },
  help: "Athena finds Google Meet links in calendar events. It never contacts Google Meet.",
});
