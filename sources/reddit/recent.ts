// Reddit's hourly check: the post or comment's link; saved and upvoted `saved:<link>`, `upvoted:<link>`, on the day
// first seen. Comment text is dropped; nsfw is "Saved a post in r/…" with nothing else
// (netlify/lib/connectors/activity-recent.ts).
import { zonedToday } from "../../lib/dates";
import { activity, allRows, clean, hash, isoOf, KEEP_SEEN, stream, str, type Dated, type Row } from "../../netlify/lib/connectors/activity-recent";

/** The owner's post or comment: the post's title, the community, the link. A private community is its name only; nsfw is "Posted in r/…" alone. */
export function redditPosted(r: Row): Dated | null {
  const date = str(r.date);
  const community = str(r.community);
  if (!date || !community) return null;
  const comment = r.kind === "comment";
  const link = str(r.link);
  if (r.private === true) return { date, entry: { kind: "posted", source: "reddit", external_id: `private:${hash(`${r.kind}\u0000${date}\u0000${r.time ?? ""}\u0000${community}`)}`, title: comment ? `Commented in ${community}` : `Posted in ${community}` } };
  if (!link) return null;
  if (r.nsfw === true) return { date, entry: { kind: "posted", source: "reddit", external_id: link, title: `Posted in ${community}` } };
  const title = comment ? str(r.on) : str(r.title);
  return { date, entry: clean({ kind: "posted", source: "reddit", external_id: link, title: title ?? (comment ? `Commented in ${community}` : `Posted in ${community}`), subtitle: community, url: link, note: comment ? "comment" : undefined }) };
}

/** A saved or upvoted item, on today: its post's title, the community, the link. nsfw or private: "Saved a post in r/…" alone. */
export function redditSaved(r: Row, how: "saved" | "upvoted", today: string): Dated | null {
  const community = str(r.community);
  const link = str(r.link);
  if (!community) return null;
  const id = `${how}:${link ?? hash(`${r.date ?? ""}\u0000${r.time ?? ""}\u0000${community}`)}`;
  if (r.private === true || r.nsfw === true || !link) return { date: today, entry: { kind: "saved", source: "reddit", external_id: id, title: `Saved a post in ${community}` } };
  const title = r.kind === "comment" ? str(r.on) : str(r.title);
  return { date: today, entry: clean({ kind: "saved", source: "reddit", external_id: id, title: title ?? `Saved a post in ${community}`, subtitle: community, url: link, note: how === "upvoted" ? "upvoted" : undefined }) };
}

export const redditRecent = activity({
  source: "reddit",
  words: { saved: "save" },
  tools: ["my_posts", "my_comments", "my_saved", "my_upvoted"],
  streams(account) {
    const posted = (tool: string) =>
      stream(tool, [tool], async (since) => {
        const { rows } = await allRows(account, tool, { after: isoOf(since), limit: 100 });
        return { entries: rows.map(redditPosted).filter((e): e is Dated => !!e), read: rows.length };
      });
    const saved = (tool: string, how: "saved" | "upvoted") =>
      stream(tool, [tool], async (_since, ctx) => {
        // No dates: the first page, and anything not seen before goes on today. The first check only remembers what's there.
        const r = await account.call(tool, { limit: 25 });
        if (r.isError) throw new Error(r.text.slice(0, 300));
        const rows = ((JSON.parse(r.text) as Row).items as Row[] | undefined) ?? [];
        const today = zonedToday(new Date(ctx.now), ctx.tz);
        const items = rows.map((row) => redditSaved(row, how, today)).filter((e): e is Dated => !!e);
        const seen = ctx.state.seen as string[] | undefined;
        const keys = items.map((e) => hash(e.entry.external_id));
        ctx.state.seen = [...new Set([...keys, ...(seen ?? [])])].slice(0, KEEP_SEEN);
        if (!seen) return { entries: [], read: rows.length };
        return { entries: items.filter((_e, i) => !seen.includes(keys[i])), read: rows.length };
      });
    return [posted("my_posts"), posted("my_comments"), saved("my_saved", "saved"), saved("my_upvoted", "upvoted")];
  },
});
