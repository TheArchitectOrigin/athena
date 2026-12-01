/**
 * Life-log services reached through their own APIs (Reddit, Spotify, Last.fm, Steam).
 * Each service's manifest is in sources/<id>/; this file keeps what its adapter and manifest share.
 *
 * None has an official hosted MCP server that any client can use, so Athena
 * calls each API itself (netlify/lib/connectors/{reddit,spotify,lastfm,steam}-direct.ts),
 * GETs only. Reddit and Spotify sign in with the owner's own app and read
 * scopes; Last.fm and Steam take an API key, and the account's URL is the
 * owner's profile address, which only the service's own domain may be.
 */
export type ApiBProvider = "reddit" | "spotify" | "lastfm" | "steam";

export const REDDIT_API_URL = "https://oauth.reddit.com";
export const SPOTIFY_API_URL = "https://api.spotify.com/v1";

/** Read-only: who you are, your own history (posts, comments, saved, upvoted), and reading posts. No messages, no voting, no posting. */
export const REDDIT_SCOPE = "identity history read";
export const SPOTIFY_SCOPE = "user-read-recently-played user-library-read user-top-read playlist-read-private playlist-read-collaborative";

/** Hosts a profile address may be on. */
export const LASTFM_HOSTS = ["www.last.fm", "last.fm", "m.last.fm"];
export const STEAM_HOSTS = ["steamcommunity.com", "www.steamcommunity.com"];
