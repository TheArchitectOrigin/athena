// Open Library: book covers by ISBN or title, and a book's first year, pages and subjects for Watch & read
// (./lookups.ts). No key or account: a public source, not in "Add an account".
import { defineSource } from "../../lib/sources/types";
import type { ArtMeta } from "../../lib/capabilities/art";

export default defineSource({
  id: "openlibrary",
  label: "Open Library",
  tagline: "Book covers and details, no key needed",
  icon: "book",
  category: "other",
  order: 31_000,
  regions: "*",
  hosts: ["openlibrary.org", "covers.openlibrary.org", "archive.org"],
  account: false,
  url: "https://openlibrary.org",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["art", "metadata"] }],
  capabilities: {
    // Covers redirect to numbered archive.org machines. Its keys have no prefix: they were kept before it had a folder.
    art: { kinds: ["isbn", "book"], images: ["covers.openlibrary.org", "archive.org", ".us.archive.org"], keyPrefix: "" } satisfies ArtMeta,
    metadata: { kinds: ["book"] },
  },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena looks up book covers and details on Open Library, with no key or account. It sends only a book's ISBN, or its title and author.",
});
