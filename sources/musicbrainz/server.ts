// MusicBrainz: artists' genres (./lookups.ts). No adapter: there's no account to read.
import { defineServer } from "../../netlify/lib/sources";
import { genres } from "./lookups";
import manifest from "./manifest";
import "../../lib/capabilities/genres.server";

export default defineServer(manifest, { capabilities: { genres } });
