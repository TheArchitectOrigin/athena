// Goodreads: books the owner has read and is reading, from their public shelf widgets (netlify/lib/connectors/feeds-goodreads.ts).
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
  url: "",
  urlHint: "https://goodreads.com/user/show/…",
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: {}, library: {} },
  panels: ["reading-history"],
  scope: "",
  readTools: ["list_books"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Paste your profile link. Athena reads your shelves and ratings. Goodreads doesn't share dates, so a book goes in your log on the day Athena first sees it. Your profile must be public. No sign-in needed.",
});
