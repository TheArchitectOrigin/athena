// Written by `npm run sources:index` from the folders in sources/: every source's manifest. Don't edit by hand.
import type { SourceManifest } from "../lib/sources/types";
import lichess from "./lichess/manifest";

export const SOURCE_MANIFESTS: readonly SourceManifest[] = [lichess];
