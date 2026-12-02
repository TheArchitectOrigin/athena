// Readwise's hourly check: `<day>:<link, or the title's key>` per book or article a day, count = that day's
// highlights. Never a highlight's or note's words (asked with text: false). netlify/lib/connectors/activity-recent.ts.
import { matchKey } from "../../lib/days";
import { activity, allRows, clean, isoOf, MAX_DAYS, num, stream, str, type Dated, type Row } from "../../netlify/lib/connectors/activity-recent";

/** One day's highlights by book or article: counts, the book's link, where (Kindle). Never the words. */
export function readwiseRows(date: string, rows: Row[]): Dated[] {
  return rows.flatMap((b) => {
    const title = str(b.title);
    const count = num(b.highlights_count);
    if (!title || !count) return [];
    const link = str(b.link);
    return [{ date, entry: clean({ kind: "highlight", source: "readwise", external_id: `${date}:${link ?? matchKey(title)}`, title, subtitle: str(b.author), count: count > 1 ? count : undefined, note: str(b.source), url: link, group: title }) }];
  });
}

export const readwiseRecent = activity({
  source: "readwise",
  tools: ["list_highlights"],
  withhold: ["search_highlights"],
  streams: (account) =>
    [
        stream("highlights", ["list_highlights"], async (since) => {
          // What reached Readwise since then names the days it was made on (a late Kindle sync points back).
          const added = await allRows(account, "list_highlights", { by: "added", after: isoOf(since), text: false });
          const days = (Array.isArray(added.body.days) ? (added.body.days as unknown[]) : []).filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-MAX_DAYS);
          const entries: Dated[] = [];
          let read = added.rows.length;
          for (const date of days) {
            const { rows } = await allRows(account, "list_highlights", { date, text: false });
            read += rows.length;
            entries.push(...readwiseRows(date, rows));
          }
          return { entries, read };
        }),
      ],
});
