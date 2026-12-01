/**
 * Media servers, chess and travel reached through their own APIs: Plex,
 * Jellyfin, Lichess, Chess.com (Entertainment) and TripIt (Places and travel).
 * Each service's manifest is in sources/<id>/; this file keeps what its adapter and manifest share.
 *
 * None runs an MCP server, so Athena calls each API itself
 * (netlify/lib/connectors/{plex,jellyfin,lichess,chesscom,tripit}-direct.ts), GETs only.
 *  - Plex: the owner's Plex token. Athena finds their server's internet
 *    address through plex.tv, so there's nothing else to type.
 *  - Jellyfin: the server's https address and an API key.
 *  - Lichess, Chess.com: a username; both APIs are public.
 *  - TripIt: OAuth 1.0 with the owner's own TripIt app (TripIt has no OAuth 2).
 *    Trips are copied into Athena's Trips; nothing is ever written to TripIt.
 */
export type MediaTravelProvider = "plex" | "jellyfin" | "lichess" | "chesscom" | "tripit";

/** Plex's directory of the owner's servers: the account's URL, since the server is found from it. */
export const PLEX_DIRECTORY_URL = "https://clients.plex.tv";
export const TRIPIT_API_URL = "https://api.tripit.com/v1";

/** Hosts a chess profile address may be on. */
export const LICHESS_HOSTS = ["lichess.org", "www.lichess.org"];
export const CHESSCOM_HOSTS = ["www.chess.com", "chess.com"];

export const REACHABLE = "Athena runs online, so it can only reach a server you can open from outside your home.";

/** The "is connected" sheet's lines (lib/connector-presets.ts `saves`). */
export const WATCHED = [
  { title: "What you watched", sub: "On your days, under Watched" },
  { title: "Films and shows", sub: "In Watch & read, one item each" },
];
export const GAMES = [{ title: "Your games", sub: "One line a day: games, wins and rating" }];
