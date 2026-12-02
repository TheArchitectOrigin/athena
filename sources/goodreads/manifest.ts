// Goodreads: books the owner has read and is reading, from their public shelf widgets (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "goodreads",
  label: "Goodreads",
  tagline: "Books you've read and are reading",
  icon: "book",
  category: "entertainment",
  order: 530,
  regions: "*",
  hosts: ["www.goodreads.com"],
  lifeLog: { step: { order: 70, text: "Goodreads: list_books with shelf read (finished: read, note \"finished\"), currently-reading (started: read, note \"started\") and to-read (want to read: saved). Subtitle = the author. Goodreads gives no dates, so a book belongs on its noticed_on day, the day Athena first saw it there." }, rule: "Goodreads", noteHosts: /(^|\.)goodreads\.com$/ },
  url: "",
  urlHint: "https://goodreads.com/user/show/…",
  auth: "none",
  connections: [
    { id: "profile", auth: "none", via: "direct", provides: ["plays", "library"] },
    // The library export, for one of these accounts (./importer.ts).
    { id: "file", auth: "none", via: "import", provides: ["plays", "library"] },
  ],
  capabilities: { plays: { kinds: ["read", "saved"], whole: true, metrics: ["books_finished_day"] }, library: { kinds: ["book"], links: { hosts: ["goodreads.com"], key: (p) => { const id = /^(\d+)/.exec(p[2] ?? "")?.[1]; if (!id || p[1] !== "show") return undefined; return p[0] === "book" ? `goodreads:book:${id}` : p[0] === "review" ? `goodreads:review:${id}` : undefined; } } } },
  panels: ["reading-history"],
  scope: "",
  readTools: ["list_books"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["list_books"], kind: "book", item: () => "book" },
  // Goodreads has no dates: a book is new if this look is the first to see it.
  glance: { tools: ["list_books"], justNoticed: true },
  activity: "the books on your shelves",
  importer: { format: "goodreads", attach: "account", accepts: { ext: ["csv"], mime: ["text/csv"] } },
  help: "Paste your profile link. Athena reads your shelves and ratings. Goodreads doesn't share dates, so a book goes in your log on the day Athena first sees it. Your profile must be public. No sign-in needed.",
});
