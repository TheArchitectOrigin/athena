// Lines several sources' manifests share: what Athena does with health and money figures, and the "is connected"
// sheet's lines for media servers and chess.

/** Health sources (Strava, Oura, Withings, Whoop, Polar). Figures are sealed (docs: security/encryption). */
export const SEALED = "Athena encrypts the figures and shows them only to you, on your days and on the Health page.";

/** Bank sources (Monzo, Starling). Money figures are sealed (lib/money.ts). */
export const MONEY_SEALED = "Athena encrypts what you spent and where, and shows it only to you: on the Money page, and on Days if you turn it on in Settings → Features → Days. It never reads your balance and never moves money.";

/** Media servers (Plex, Jellyfin). */
export const REACHABLE = "Athena runs online, so it can only reach a server you can open from outside your home.";

/** The "is connected" sheet's lines (lib/connector-presets.ts `saves`) for a media server. */
export const WATCHED = [
  { title: "What you watched", sub: "On your days, under Watched" },
  { title: "Films and shows", sub: "In Watch & read, one item each" },
];
/** The same for chess (Lichess, Chess.com). */
export const GAMES = [{ title: "Your games", sub: "One line a day: games, wins and rating" }];
