/**
 * Life-log services reached through their own APIs (Trakt, YouTube, Letterboxd, Goodreads).
 * Each service's manifest is in sources/<id>/; this file keeps what its adapter and manifest share.
 *
 * None goes through MCP: none of the four publishes an MCP server anyone can
 * use. Athena calls each one itself (netlify/lib/connectors/trakt-*.ts,
 * sources/youtube/adapter.ts, feeds-*.ts), GETs only.
 *  - Trakt and YouTube sign in with the owner's own OAuth app (Trakt's, with
 *    PKCE and no client secret, or the Google client Gmail uses).
 *  - Letterboxd and Goodreads need no sign-in: Athena reads the owner's
 *    public profile (Letterboxd's diary feed, Goodreads' shelf widgets), from
 *    the link they paste, on letterboxd.com or
 *    goodreads.com only (the adapter's checkAddress refuses anything else).
 */
export const YOUTUBE_READ_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
