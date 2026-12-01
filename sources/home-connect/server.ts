// Home Connect's adapter, read-only: Monitor and IdentifyAppliance only (netlify/lib/connectors/homeconnect-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { homeConnectAdapter } from "../../netlify/lib/connectors/homeconnect-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: homeConnectAdapter });
