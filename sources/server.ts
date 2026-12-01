// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:
// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.
import type { SourceServer } from "../netlify/lib/sources";
import bluesky from "./bluesky/server";
import chesscom from "./chesscom/server";
import eventbrite from "./eventbrite/server";
import fastmail from "./fastmail/server";
import gmail from "./gmail/server";
import goodreads from "./goodreads/server";
import google_calendar from "./google-calendar/server";
import google_docs from "./google-docs/server";
import icloud_calendar from "./icloud-calendar/server";
import icloud_contacts from "./icloud-contacts/server";
import jellyfin from "./jellyfin/server";
import lastfm from "./lastfm/server";
import letterboxd from "./letterboxd/server";
import lichess from "./lichess/server";
import listenbrainz from "./listenbrainz/server";
import mastodon from "./mastodon/server";
import netflix from "./netflix/server";
import oura from "./oura/server";
import outlook_calendar from "./outlook-calendar/server";
import outlook_mail from "./outlook-mail/server";
import plex from "./plex/server";
import polar from "./polar/server";
import raindrop from "./raindrop/server";
import readwise from "./readwise/server";
import reddit from "./reddit/server";
import spotify from "./spotify/server";
import steam from "./steam/server";
import strava from "./strava/server";
import todoist from "./todoist/server";
import trakt from "./trakt/server";
import tripit from "./tripit/server";
import whoop from "./whoop/server";
import withings from "./withings/server";
import youtube from "./youtube/server";

export const SOURCE_SERVERS: readonly SourceServer[] = [bluesky, chesscom, eventbrite, fastmail, gmail, goodreads, google_calendar, google_docs, icloud_calendar, icloud_contacts, jellyfin, lastfm, letterboxd, lichess, listenbrainz, mastodon, netflix, oura, outlook_calendar, outlook_mail, plex, polar, raindrop, readwise, reddit, spotify, steam, strava, todoist, trakt, tripit, whoop, withings, youtube];
