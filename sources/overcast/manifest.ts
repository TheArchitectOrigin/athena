// Overcast: no account. Its OPML export is read on the device in the owner's zone (sources/overcast/importer.ts).
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "overcast",
  label: "Overcast",
  tagline: "Podcasts you've played, from a file",
  icon: "headphones",
  category: "entertainment",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["listened"] } },
  importer: {
    format: "overcast",
    accepts: { ext: ["opml", "xml"], mime: ["text/xml", "text/x-opml", "application/xml"] },
    card: { name: "Overcast", tagline: "Podcasts you've played, from a file", aliases: "podcast podcasts listening episodes opml", unit: ["episode", "episodes"], order: 30 },
  },
  help: "No sign-in. At overcast.fm, open Account and download the OPML with everything, then import it here.",
});
