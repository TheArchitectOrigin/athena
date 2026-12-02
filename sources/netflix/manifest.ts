// Netflix: import only. Netflix shares no viewing history with apps, so the owner downloads it (Viewing activity →
// Download all) and imports the CSV (app/src/components/netflix-import.ts). Athena never calls Netflix.
import { defineSource } from "../../lib/sources/types";
import { NETFLIX_URL } from "./preset";

export default defineSource({
  id: "netflix",
  label: "Netflix",
  tagline: "What you've watched, from a file",
  icon: "tv",
  category: "entertainment",
  order: 740,
  regions: "*",
  hosts: [],
  url: NETFLIX_URL,
  auth: "none",
  connections: [{ id: "file", auth: "none", via: "import", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched"] }, library: { kinds: ["film", "tv"] } },
  panels: ["viewing-history"],
  scope: "",
  readTools: [],
  recipes: ["life-log"],
  lifeLog: { step: { order: 50, text: "Netflix (no API): the owner's import writes Netflix's watched entries. Write your Trakt or Letterboxd entries as usual: Athena folds them into the Netflix entry for the same show or film, with your episode numbers, rating and link." } },
  importer: { format: "netflix", attach: "account", accepts: { ext: ["csv"], mime: ["text/csv"] } },
  help: "No sign-in. Netflix doesn't share your viewing history with apps, so you download it from Netflix and import it here, once for each profile.",
});
