// Goodreads's adapter (netlify/lib/connectors/feeds-goodreads.ts).
import { defineServer } from "../../netlify/lib/sources";
import { goodreadsAdapter } from "../../netlify/lib/connectors/feeds-goodreads";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: goodreadsAdapter });
