// iCloud Contacts's adapter (netlify/lib/connectors/icloud-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { icloudAdapter } from "../../netlify/lib/connectors/icloud-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: icloudAdapter });
