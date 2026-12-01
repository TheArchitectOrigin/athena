/**
 * Each source's place in the "Add an account" directory, as the lists in lib/presets/ ordered them. A manifest's
 * `order` is its index here times ten (lib/sources/sources.test.ts checks), so moving a preset into sources/ keeps
 * the directory as it was. "custom" (Other MCP server) always comes last.
 */
export const PRESET_ORDER: readonly string[] = [
  "gmail", "google-calendar", "granola", "linear", "slack", "github", "notion", "atlassian", "asana", "clickup",
  "monday", "trello", "todoist", "gitlab", "sentry", "netlify", "supabase", "posthog", "neon", "buildkite",
  "datadog", "miro", "zoom", "fireflies", "tldv", "fellow", "krisp", "circleback", "otter", "fathom",
  "readai", "calendly", "front", "missive", "dropbox", "box", "airtable", "coda", "hubspot", "attio",
  "close", "intercom", "gorgias", "helpscout", "zapier", "make", "activepieces", "outlook-mail", "outlook-calendar", "fastmail",
  "trakt", "youtube", "letterboxd", "goodreads", "reddit", "spotify", "lastfm", "steam", "icloud-calendar", "icloud-contacts",
  "strava", "oura", "withings", "whoop", "polar", "readwise", "readwise-reader", "bluesky", "mastodon", "plex",
  "jellyfin", "lichess", "chesscom", "tripit", "netflix", "swarm", "opensky", "google-routes", "tfl", "national-rail",
  "dvla", "dvsa-mot", "habitify", "monzo", "starling", "octopus", "home-connect", "google-docs", "listenbrainz", "raindrop",
  "eventbrite", "custom",
];

/** A preset's order number: its index times ten; a new source not in the list goes after the rest, before "custom". */
export function presetOrder(id: string): number {
  const i = PRESET_ORDER.indexOf(id);
  return i < 0 ? 10_000 : i * 10;
}
