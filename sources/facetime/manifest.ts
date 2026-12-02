// FaceTime: its call links. A link on one of its `calls` hosts is a meeting's join link (lib/call-links.ts).
// No account, and Athena never contacts FaceTime.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "facetime",
  label: "FaceTime",
  tagline: "Call links",
  icon: "note",
  category: "meetings",
  order: 30_020,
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
  calls: ["facetime.apple.com"],
  app: { noMark: true },
  help: "Athena finds FaceTime links in calendar events. It never contacts FaceTime.",
});
