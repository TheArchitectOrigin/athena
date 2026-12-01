// BBC iPlayer: no account. The BBC's account data is read on the device in the owner's zone (sources/iplayer/importer.ts).
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "iplayer",
  label: "BBC iPlayer",
  tagline: "What you've watched, from your BBC account data",
  icon: "tv",
  category: "entertainment",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched"] }, library: { kinds: ["film", "tv"] } },
  importer: {
    format: "iplayer",
    accepts: { ext: ["zip", "csv"], mime: ["application/zip", "text/csv"] },
    card: {
      name: "BBC iPlayer",
      tagline: "What you've watched, from your BBC account data",
      aliases: "bbc iplayer tv television programmes watching shows series",
      unit: ["programme", "programmes"],
      order: 90,
      sample: "Series and films, with a sample file",
    },
  },
  help: "No sign-in. Ask the BBC for your personal data from your BBC account settings, and import the file it sends.",
});
