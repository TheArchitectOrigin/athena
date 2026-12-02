// OneDrive and SharePoint: their links flagged as private before an assistant is shared (lib/team-share.ts). No
// account, and Athena never contacts them.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "onedrive",
  label: "OneDrive",
  tagline: "Shared files",
  icon: "folder",
  category: "docs",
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
  privateHosts: ["sharepoint.com", "onedrive.live.com"],
  app: { noMark: true },
  help: "Athena flags OneDrive and SharePoint links before you share an assistant. It never contacts either.",
});
