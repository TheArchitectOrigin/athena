// Deezer: album covers by name (./lookups.ts). No adapter: there's no account to read.
import { defineServer } from "../../netlify/lib/sources";
import { art } from "./lookups";
import manifest from "./manifest";
import "../../lib/capabilities/art.server";

export default defineServer(manifest, { capabilities: { art } });
