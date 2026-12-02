// Open Library: book covers and details (./lookups.ts). No adapter: there's no account to read.
import { defineServer } from "../../netlify/lib/sources";
import { art, metadata } from "./lookups";
import manifest from "./manifest";
import "../../lib/capabilities/art.server";
import "../../lib/capabilities/metadata.server";

export default defineServer(manifest, { capabilities: { art, metadata } });
