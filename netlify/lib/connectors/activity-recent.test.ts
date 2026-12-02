// Your activity beyond plays and watches (activity-recent.ts, activity-metrics.ts, media-sync.ts), with each account
// faked at its own tools: what each read asks for, how its rows become entries (the Life log recipe's rules and ids),
// what never gets in (other people's names and words, highlight text, nsfw), counting, metrics and the recipe trim.
// The real path on Postgres is activity.db.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "./activity-recent";
import { polarHealth } from "../../../sources/polar/adapter";
import { METRICS, metricsFor } from "./activity-metrics";
import { goodreadsRecent } from "../../../sources/goodreads/recent";
import { raindropRecent } from "../../../sources/raindrop/recent";
import { eventbriteRecent } from "../../../sources/eventbrite/recent";
import { activityLine, countNew, tallyOf, wordOf, type RecentRead, type RecentStream, type StreamContext } from "./media-sync";
import type { EntryInput } from "../../../lib/days";
import { lifeLogPrompt, RECIPE_PROMPTS } from "./recipes";
import { activityLineFromStats } from "../../../lib/activity-words";

import { all, ctx, fake, NOW, titles } from "./recent-test-kit";

type Row = Record<string, unknown>;

// ---------- Posts ----------

test("Social: the owner's first words without handles or links; a reply with no name; quote posts; content warnings", () => {
  assert.equal(A.firstWords("@friend.bsky.social thanks! See https://example.com/x for more"), "thanks! See for more");
  assert.equal(A.postTitle({ kind: "reply", text: "@alice@mastodon.social agreed, that's the one" }), "Replied: agreed, that's the one");
  assert.equal(A.postTitle({ kind: "post", quote: true, text: "this" }), "Quoted a post");
  assert.equal(A.postTitle({ kind: "post", content_warning: "Spoilers for Severance", text: "the ending!" }), "Spoilers for Severance");
  assert.ok(A.firstWords("word ".repeat(40)).length <= 81);
});

test("Social: a busy day is one count entry plus the 3 most liked, the day's single posts go, and each post counts once", () => {
  const post = (i: number, likes = 0) => ({ kind: "post", text: `Post ${i}`, link: `https://bsky.app/profile/me/post/${i}`, likes });
  const quiet = A.socialDay({ id: "bluesky", label: "Bluesky" }, "2026-11-12", [post(1), post(2)]);
  assert.deepEqual([titles(quiet), quiet.keep], [["Post 1", "Post 2"], undefined]);
  const busy = A.socialDay({ id: "bluesky", label: "Bluesky" }, "2026-11-12", Array.from({ length: 12 }, (_, i) => post(i, i === 4 ? 50 : i === 7 ? 30 : i === 9 ? 20 : 1)));
  assert.deepEqual(titles(busy), ["12 posts on Bluesky", "Post 4", "Post 7", "Post 9"]);
  assert.deepEqual(busy.entries[0].entry, { kind: "posted", source: "bluesky", external_id: "posts:2026-11-12", title: "12 posts on Bluesky", count: 12 });
  assert.equal(busy.entries[1].entry.note, A.TOP_NOTE);
  assert.deepEqual(busy.keep, ["posts:2026-11-12", "https://bsky.app/profile/me/post/4", "https://bsky.app/profile/me/post/7", "https://bsky.app/profile/me/post/9"]);
  // Two posts already counted when it was quiet; the busy day's tally adds the other ten.
  const counted: Record<string, [number, string]> = {};
  countNew(quiet.tally, counted, "2026-10-01");
  assert.deepEqual(countNew(busy.tally, counted, "2026-10-01"), { post: 10 });
});

// ---------- Health ----------

test("Health: the last 3 days every check, the source's late days (Polar's changed days, when allowed), sealed days only (no entries), empty days skipped", async () => {
  const acct = fake((n, a) =>
    n === "changed_days" ? { items: ["2026-11-01", "2026-11-12"] } : a.date === "2026-11-11" ? { date: a.date, source: "polar", sleep_minutes: 420, workouts: [{ type: "run", minutes: 30, start: "07:00" }] } : { date: a.date, source: "polar", workouts: [] },
  );
  const r = await all(A.healthRecent("polar", polarHealth), acct)[0].read(NOW - 3600_000, ctx({}, ["day_summary", "changed_days"]));
  assert.deepEqual(acct.calls.map((c) => c.args.date ?? c.name), ["changed_days", "2026-11-01", "2026-11-10", "2026-11-11", "2026-11-12"]);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(r.health, [{ date: "2026-11-11", source: "polar", sleep_minutes: 420, workouts: [{ type: "run", minutes: 30, start: "07:00" }] }]);
  assert.deepEqual(r.tally!.map((t) => t.word), ["workout", "health day"]);
  // Without changed_days allowed, Polar's new-data list is left alone.
  const quiet = fake((_n, a) => ({ date: a.date, source: "polar" }));
  await all(A.healthRecent("polar", polarHealth), quiet)[0].read(NOW - 3600_000, ctx({}, ["day_summary"]));
  assert.ok(!quiet.calls.some((c) => c.name === "changed_days"));
  assert.equal(A.healthDayOf({ date: "2026-11-12", nonsense: 1 }, "oura", "2026-11-12"), null, "a day that won't read is skipped, not saved");
});

// ---------- Counting, the line, metrics ----------

test("Counting: each thing once however many checks see it, a count that grows adds the difference, and the line says each kind", () => {
  const counted: Record<string, [number, string]> = {};
  const chess = { date: "2026-11-12", entry: { kind: "chess" as const, source: "lichess", external_id: "chess:2026-11-12", title: "Chess on Lichess", count: 2 } };
  assert.deepEqual(countNew([tallyOf(chess)], counted, "2026-10-01"), { "chess game": 2 });
  assert.deepEqual(countNew([tallyOf(chess)], counted, "2026-10-01"), {});
  assert.deepEqual(countNew([tallyOf({ ...chess, entry: { ...chess.entry, count: 3 } })], counted, "2026-10-01"), { "chess game": 1 });
  assert.equal(tallyOf({ date: "2026-11-12", entry: { kind: "habit", source: "habitify", external_id: "h:2026-11-12", title: "Read", count: 0 } }).n, 0, "a missed habit isn't new");
  assert.deepEqual([wordOf({ kind: "saved" }, goodreadsRecent.words), wordOf({ kind: "saved" }, raindropRecent.words), wordOf({ kind: "other" }, eventbriteRecent.words), wordOf({ kind: "saved" }), wordOf({ kind: "other" })], ["book", "bookmark", "event", "like", null]);
  assert.equal(activityLine({ plays: 6, watches: 1, likes: 0, counts: { book: 2, workout: 1 } }), "6 plays, 1 watch, 2 books, 1 workout");
  assert.equal(activityLineFromStats({ plays_new: 6, watches_new: 1, books_new: 2, workouts_new: 1, chess_games_new: 1 }), "6 plays, 1 watch, 2 books, 1 chess game, 1 workout");
  assert.equal(activityLine({ plays: 0, watches: 0, likes: 0 }), "Nothing new");
});

test("Metrics: worked out from the day's entries, the recipe's names, and only for sources that are read", () => {
  const row = (kind: string, source: string, extra: Row = {}) => ({ id: `${source}${kind}${Math.random()}`, date: "2026-11-12", kind, source, count: 1, minutes: null, note: null, grp: null, folded_into: null, ...extra }) as never;
  const value = (name: string, rows: never[]) => METRICS.find((m) => m.name === name)!.value(rows);
  assert.equal(value("books_finished_day", [row("read", "goodreads", { note: "finished" }), row("read", "goodreads", { note: "started" })]), 1);
  assert.equal(value("highlights_made_day", [row("highlight", "readwise", { count: 3 }), row("highlight", "readwise")]), 4);
  assert.equal(value("game_minutes_day", [row("played", "steam", { minutes: 90 }), row("played", "steam", { minutes: 30 })]), 120);
  assert.equal(value("game_minutes_day", [row("played", "steam", { minutes: 90 }), row("played", "steam")]), undefined, "a game with no earlier total leaves the day out");
  assert.equal(value("game_minutes_day", []), 0, "read, nothing played: 0");
  assert.equal(value("chess_games_day", [row("chess", "lichess", { count: 2 }), row("chess", "chesscom")]), 3);
  assert.equal(value("posts_made_day", [row("posted", "bluesky", { count: 12 }), row("posted", "bluesky", { note: A.TOP_NOTE }), row("posted", "reddit")]), 13);
  const film = row("watched", "trakt", { id: "f1" });
  assert.equal(value("films_watched_day", [film, row("watched", "letterboxd", { folded_into: "f1" })]), 1, "one film from two sources");
  assert.equal(value("episodes_watched_day", [row("watched", "plex", { grp: "Severance", count: 2 })]), 2);
  assert.deepEqual(metricsFor(["goodreads", "strava"]), ["books_finished_day"], "health makes no metric");
  assert.deepEqual(metricsFor(["bluesky"]), ["posts_made_day"]);
});

// ---------- The evening run's recipe ----------

test("Recipe: a source read whole loses its rules, health and places keep theirs, counted metrics go; with nothing covered it's unchanged", () => {
  assert.equal(lifeLogPrompt(new Set()), RECIPE_PROMPTS["life-log"]);
  const t = lifeLogPrompt(new Set(["goodreads", "steam", "strava", "oura", "withings", "whoop", "polar"]), new Set(["books_finished_day", "game_minutes_day"]));
  assert.ok(!t.includes("   - Goodreads:") && !t.includes("   - Games (Steam):") && !t.includes("   - Whoop and Polar:"));
  assert.ok(t.includes("   - Health (Strava, Oura, Withings, Whoop, Polar):"), "the rule never to write a health figure stays");
  assert.ok(t.includes("   - Readwise:") && t.includes("   - Places"));
  assert.ok(!t.includes('"books_finished_day"') && !t.includes('"game_minutes_day"') && t.includes('"chess_games_day"'));
  assert.match(t, /Your activity already saved everything from goodreads, oura, polar, steam, strava, whoop, withings/);
  assert.match(t, /Athena counts books_finished_day, game_minutes_day itself/);
  // Media too: every source with a direct adapter is read whole.
  const media = lifeLogPrompt(new Set(["trakt", "letterboxd", "plex", "jellyfin", "youtube", "spotify", "lastfm", "listenbrainz"]));
  for (const rule of ["   - Trakt:", "   - Letterboxd:", "   - Plex, Jellyfin:", "   - YouTube:", "   - Music (Spotify, Last.fm):", "   - ListenBrainz:"]) assert.ok(!media.includes(rule), rule);
  assert.ok(media.includes("   - Netflix (no API):"), "Netflix (a file import, no adapter) keeps its rule");
  // Chess stays while only one of its sites is covered.
  assert.ok(lifeLogPrompt(new Set(["lichess"])).includes("   - Chess (Lichess, Chess.com):"));
  // Unless the Life log reads only Lichess.
  assert.ok(!lifeLogPrompt(new Set(["lichess"]), new Set(), new Set(["lichess", "trakt"])).includes("   - Chess (Lichess, Chess.com):"));
  assert.ok(lifeLogPrompt(new Set(["lichess"]), new Set(), new Set(["lichess", "chesscom"])).includes("   - Chess (Lichess, Chess.com):"));
});
