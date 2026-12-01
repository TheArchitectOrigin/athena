// Letterboxd's adapter (netlify/lib/connectors/feeds-letterboxd.ts).
import { defineServer } from "../../netlify/lib/sources";
import { letterboxdAdapter } from "../../netlify/lib/connectors/feeds-letterboxd";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: letterboxdAdapter });
