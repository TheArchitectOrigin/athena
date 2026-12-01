// Netflix's adapter: import only, nothing to call (netlify/lib/connectors/netflix-history.ts).
import { defineServer } from "../../netlify/lib/sources";
import { netflixAdapter } from "../../netlify/lib/connectors/netflix-history";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: netflixAdapter });
