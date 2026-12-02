// Amazon's data export: no account. Read on the device in the owner's zone (sources/amazon/importer.ts): orders into
// Purchases, Kindle, Audible and Prime Video into Days and Watch & read.
import { defineFileSource } from "../../lib/sources/types";

export default defineFileSource({
  id: "amazon",
  label: "Amazon",
  tagline: "Orders, Kindle, Audible and Prime Video, from your data export",
  icon: "bag",
  category: "money",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["plays", "library", "purchases"] }],
  capabilities: {
    plays: { kinds: ["read", "listened", "watched"], writes: { kindle: "Kindle", audible: "Audible", prime_video: "Prime Video" } },
    library: { kinds: ["book"], writes: { kindle: "Kindle", audible: "Audible" } },
    purchases: {},
  },
  importer: {
    format: "amazon",
    accepts: { ext: ["zip", "csv"], mime: ["application/zip", "text/csv"] },
    card: {
      name: "Amazon",
      tagline: "Orders, Kindle, Audible and Prime Video, from your data export",
      aliases: "shopping orders purchases returns kindle audible prime video books audiobooks reading watching",
      unit: ["thing", "things"],
      order: 60,
      sample: "Orders, Kindle, Audible and Prime Video, with a sample export",
    },
  },
  help: "No sign-in. Ask Amazon for your data under Request your data, and import the zip it sends.",
});
