/**
 * Readwise highlights and your own Bluesky and Mastodon posts, for the Life log.
 * Each service's manifest is in sources/<id>/; this file keeps what its adapter and manifest share.
 *
 * None has an MCP server Athena can use, so Athena calls each API itself
 * (netlify/lib/connectors/{readwise,bluesky,mastodon}-direct.ts), GETs only.
 *  - Readwise: the owner's access token (readwise.io/access_token).
 *  - Bluesky: no sign-in. Your profile link or handle; posts come from
 *    Bluesky's public AppView, the same posts anyone can see.
 *  - Mastodon: your profile link (which names your server) and an access
 *    token with read access only, made in Preferences → Development.
 */
export type ReadingSocialProvider = "readwise" | "readwise-reader" | "bluesky" | "mastodon";

export const READWISE_API_URL = "https://readwise.io/api/v2";
/** Bluesky's public AppView: reads anyone's public posts, no sign-in. */
export const BLUESKY_APPVIEW_URL = "https://public.api.bsky.app";
/** Profile links a Bluesky account may be given as. */
export const BLUESKY_HOSTS = ["bsky.app", "www.bsky.app"];
/** Readwise's own hosted MCP server: Reader documents and highlights, signed in with OAuth (Athena registers itself). */
export const READWISE_MCP_URL = "https://mcp2.readwise.io/mcp";
/** Of Readwise's openid, read and write: read only, so its tools that tag, move or delete are refused by Readwise too. */
export const READWISE_MCP_SCOPE = "read";
/** The only Mastodon permission Athena asks for. */
export const MASTODON_SCOPE = "read";
