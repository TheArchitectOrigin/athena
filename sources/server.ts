// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:
// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.
import type { SourceServer } from "../netlify/lib/sources";
import lichess from "./lichess/server";

export const SOURCE_SERVERS: readonly SourceServer[] = [lichess];
