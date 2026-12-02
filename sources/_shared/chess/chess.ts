/**
 * Chess shared by Lichess and Chess.com (sources/lichess/, sources/chesscom/): a game from the owner's side, the
 * window's one line for the Life log ("Chess: 4 games, 3 wins, rating 1520"), the username a profile address
 * gives, and the list_games tool.
 */
import { AthenaInputError } from "../../../lib/db";
import { clean } from "../../../netlify/lib/connectors/tool-kit";
import { CURSOR_PROP, WINDOW_PROPS, readOnly, type LifeTool } from "../../../netlify/lib/connectors/lifelog-b-http";

export type ChessResult = "win" | "loss" | "draw";

/** One game, from the owner's side. */
export interface ChessGame {
  date: string;
  time: string;
  at: string;
  opponent?: string;
  opponent_rating?: number;
  colour: "white" | "black";
  result: ChessResult;
  /** "5+3", "10+0", "1 day per move". */
  time_control?: string;
  /** bullet, blitz, rapid, classical, daily or correspondence. */
  speed?: string;
  variant?: string;
  rated?: boolean;
  rating_after?: number;
  rating_change?: number;
  link?: string;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The window's totals and its line for the Life log. The rating is the latest
 * rating after a game, in the speed played most (so blitz, not one odd bullet game).
 */
export function chessSummary(games: ChessGame[]): { games: number; wins: number; losses: number; draws: number; rating?: number; rating_speed?: string; line?: string } {
  const wins = games.filter((g) => g.result === "win").length;
  const losses = games.filter((g) => g.result === "loss").length;
  const draws = games.length - wins - losses;
  if (!games.length) return { games: 0, wins, losses, draws };
  const bySpeed = new Map<string, number>();
  for (const g of games) bySpeed.set(g.speed ?? "", (bySpeed.get(g.speed ?? "") ?? 0) + 1);
  const speed = [...bySpeed.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const latest = [...games].filter((g) => (g.speed ?? "") === speed && g.rating_after !== undefined).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const rating = latest?.rating_after;
  const parts = [`Chess: ${plural(games.length, "game")}`, wins ? plural(wins, "win") : "no wins", ...(rating !== undefined ? [`rating ${rating}`] : [])];
  return clean({ games: games.length, wins, losses, draws, rating, rating_speed: speed || undefined, line: parts.join(", ") }) as ReturnType<typeof chessSummary>;
}

/** A clock as people say it: 300 s + 3 → "5+3", 90 s → "1.5+0". */
export function clockText(initialSeconds: number, increment: number): string {
  const min = initialSeconds / 60;
  return `${Number.isInteger(min) ? min : Number(min.toFixed(2))}+${increment}`;
}

/** The username from what was typed: the name itself, an @name, or a profile address on one of `hosts` (path after `prefix`). */
export function chessUsername(raw: string, hosts: string[], prefix: RegExp, service: string, shape: RegExp): string {
  let v = raw.trim().replace(/^@/, "");
  if (/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}\//i.test(v)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    } catch {
      throw new AthenaInputError(`That isn't a ${service} username. Type just the name you sign in with.`);
    }
    if (!hosts.includes(url.hostname.toLowerCase())) throw new AthenaInputError(`That isn't a ${service} address. Type just your ${service} username.`);
    v = url.pathname.replace(prefix, "").split("/")[0] ?? "";
  }
  if (!shape.test(v)) throw new AthenaInputError(`That isn't a ${service} username. Type just the name you sign in with.`);
  return v;
}

export function chessTool<C>(service: string, run: LifeTool<C>["run"], extra = ""): LifeTool<C> {
  return {
    name: "list_games",
    summary: "See the games you played",
    description: `The owner's ${service} games, newest first: opponent and their rating, the owner's colour, result (win, loss or draw), time control ("5+3"), speed, whether rated, the owner's rating after the game (and the change, when ${service} gives it), the owner's local date and time, and a link. Plus summary: games, wins, losses, draws, the latest rating in the speed played most, and line, the Life log's one line for the window ("Chess: 4 games, 3 wins, rating 1520"). Filter with date (one local day) or after/before; page with next_cursor, and take summary from the first page only when there's no next_cursor.${extra}`,
    inputSchema: { type: "object", properties: { ...WINDOW_PROPS, limit: { type: "integer", minimum: 1, maximum: 100 }, ...CURSOR_PROP } },
    annotations: readOnly,
    run,
  };
}
