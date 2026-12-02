// Raindrop.io's hourly check: the history load's ids (./backfill.ts; netlify/lib/connectors/activity-recent.ts).
import { activity, allRows, isoOf, stream } from "../../netlify/lib/connectors/activity-recent";
import { raindropRows } from "./backfill";

export const raindropRecent = activity({
  source: "raindrop",
  tools: ["list_bookmarks"],
  withhold: ["search_bookmarks"],
  words: { saved: "bookmark" },
  streams: (account) =>
    [
        stream("bookmarks", ["list_bookmarks"], async (since) => {
          const { rows } = await allRows(account, "list_bookmarks", { after: isoOf(since), limit: 50 });
          return { entries: raindropRows(rows).entries, read: rows.length };
        }),
      ],
});
