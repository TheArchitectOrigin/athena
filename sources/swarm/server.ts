// Swarm's adapter, read-only over Foursquare's API (netlify/lib/connectors/swarm-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { swarmAdapter } from "../../netlify/lib/connectors/swarm-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: swarmAdapter });
