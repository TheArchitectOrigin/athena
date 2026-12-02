// The hourly check for a chess site (Lichess, Chess.com): `chess:<day>`, one entry a site a day, the games and the
// summary's line. No opponent, ever (netlify/lib/connectors/activity-recent.ts).
import { activity, allRows, clean, daysFrom, stream, type Dated, type Row } from "../../../netlify/lib/connectors/activity-recent";
import { chessSummary, type ChessGame } from "./chess";

/** One chess entry a site a day (`source` is its manifest: id and label). */
export function chessDay(source: { id: string; label: string }, date: string, games: Row[]): Dated[] {
  if (!games.length) return [];
  const s = chessSummary(games as unknown as ChessGame[]);
  return [{ date, entry: clean({ kind: "chess", source: source.id, external_id: `chess:${date}`, title: `Chess on ${source.label}`, count: s.games > 1 ? s.games : undefined, note: s.line }) }];
}

export const chessRecent = (source: { id: string; label: string }) =>
  activity({
  source: source.id,
  tools: ["list_games"],
  streams: (account) =>
    [
        stream("games", ["list_games"], async (since, ctx) => {
          const entries: Dated[] = [];
          let read = 0;
          for (const date of daysFrom(since, ctx)) {
            const { rows } = await allRows(account, "list_games", { date });
            read += rows.length;
            entries.push(...chessDay(source, date, rows));
          }
          return { entries, read };
        }),
      ],
});
