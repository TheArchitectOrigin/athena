// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:
// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.
import type { SourceServer } from "../netlify/lib/sources";
import bluesky from "./bluesky/server";
import chesscom from "./chesscom/server";
import eventbrite from "./eventbrite/server";
import goodreads from "./goodreads/server";
import jellyfin from "./jellyfin/server";
import lastfm from "./lastfm/server";
import letterboxd from "./letterboxd/server";
import lichess from "./lichess/server";
import listenbrainz from "./listenbrainz/server";
import mastodon from "./mastodon/server";
import netflix from "./netflix/server";
import oura from "./oura/server";
import plex from "./plex/server";
import polar from "./polar/server";
import raindrop from "./raindrop/server";
import readwise from "./readwise/server";
import reddit from "./reddit/server";
import spotify from "./spotify/server";
import steam from "./steam/server";
import strava from "./strava/server";
import trakt from "./trakt/server";
import tripit from "./tripit/server";
import whoop from "./whoop/server";
import withings from "./withings/server";
import youtube from "./youtube/server";

export const SOURCE_SERVERS: readonly SourceServer[] = [bluesky, chesscom, eventbrite, goodreads, jellyfin, lastfm, letterboxd, lichess, listenbrainz, mastodon, netflix, oura, plex, polar, raindrop, readwise, reddit, spotify, steam, strava, trakt, tripit, whoop, withings, youtube];
