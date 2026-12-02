// Home Connect: its adapter (./adapter.ts), read-only (Monitor and IdentifyAppliance only), and the appliances
// capability (lib/capabilities/appliances.ts).
import { defineServer } from "../../netlify/lib/sources";
import { homeConnectAdapter, homeConnectAppliances } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: homeConnectAdapter, capabilities: { appliances: homeConnectAppliances } });
