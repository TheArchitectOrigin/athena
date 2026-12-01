// Google Docs's adapter (netlify/lib/connectors/google-docs.ts).
import { defineServer } from "../../netlify/lib/sources";
import { googleDocsAdapter } from "../../netlify/lib/connectors/google-docs";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: googleDocsAdapter });
