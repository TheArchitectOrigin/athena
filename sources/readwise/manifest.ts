// Readwise: what the owner highlights as they read, with their own access token (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { READWISE_API_URL } from "../../lib/presets/reading-social";

export default defineSource({
  id: "readwise",
  label: "Readwise",
  tagline: "What you highlight as you read",
  icon: "bookmark",
  category: "entertainment",
  order: 650,
  regions: "*",
  hosts: ["readwise.io"],
  lifeLog: { step: { order: 80, text: "Readwise: list_highlights with by: added, after = the window's start and text: false, then for each day in its days (a late Kindle sync can name earlier days) list_highlights with date and text: false. One highlight entry per book or article per day: title, subtitle = the author, count = that day's highlights, note = where (Kindle), url = its link; never a highlight's or note's words. A book from Goodreads and Readwise on one day is two entries of different kinds, which is right. Metric \"highlights_made_day\" (that day's count), only when Readwise is connected." }, rule: "Readwise", noteHosts: /(^|\.)readwise\.io$|(^|\.)amazon\.[a-z.]+$/ },
  url: READWISE_API_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["highlight"], whole: true, metrics: ["highlights_made_day"] } },
  scope: "",
  readTools: ["list_highlights", "search_highlights"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["search_highlights", "list_highlights"], kind: "book", item: (o) => (o.kind === "book" || o.kind === undefined ? "book" : o.kind === "post" ? "post" : "page") },
  // What reached Readwise since the last run, whichever day it was highlighted (a late Kindle sync counts).
  glance: { tools: ["list_highlights"], args: { by: "added", text: false } },
  activity: "how many highlights you made",
  help: "Copy your access token at readwise.io/access_token and paste it here. Athena reads your highlights and notes from Kindle, Apple Books, Reader and the rest. Your days say which books you highlighted, never the highlights themselves.",
  app: { keyGuide: { steps: [{ title: "Copy your access token", sub: "If the page shows none, choose Get Access Token.", open: "https://readwise.io/access_token" }], heads_up: "Your days name the books you highlighted, never the highlights. Ask can still search them for you." }, keyShape: { test: /^[A-Za-z0-9]{30,80}$/, hint: "A Readwise token is one long run of letters and numbers." } },
});
