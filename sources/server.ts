// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:
// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.
import type { SourceServer } from "../netlify/lib/sources";
import google_routes from "./google-routes/server";
import habitify from "./habitify/server";
import home_connect from "./home-connect/server";
import lichess from "./lichess/server";
import monzo from "./monzo/server";
import national_rail from "./national-rail/server";
import octopus from "./octopus/server";
import opensky from "./opensky/server";
import starling from "./starling/server";
import swarm from "./swarm/server";
import tfl from "./tfl/server";

export const SOURCE_SERVERS: readonly SourceServer[] = [google_routes, habitify, home_connect, lichess, monzo, national_rail, octopus, opensky, starling, swarm, tfl];
