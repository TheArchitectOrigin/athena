// Written by `npm run sources:index` from the folders in sources/: every source's manifest. Don't edit by hand.
import type { SourceManifest } from "../lib/sources/types";
import google_routes from "./google-routes/manifest";
import habitify from "./habitify/manifest";
import home_connect from "./home-connect/manifest";
import lichess from "./lichess/manifest";
import monzo from "./monzo/manifest";
import national_rail from "./national-rail/manifest";
import octopus from "./octopus/manifest";
import opensky from "./opensky/manifest";
import starling from "./starling/manifest";
import swarm from "./swarm/manifest";
import tfl from "./tfl/manifest";

export const SOURCE_MANIFESTS: readonly SourceManifest[] = [google_routes, habitify, home_connect, lichess, monzo, national_rail, octopus, opensky, starling, swarm, tfl];
