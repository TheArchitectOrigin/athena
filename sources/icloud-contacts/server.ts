// iCloud Contacts's adapter (sources/_shared/apple/adapter.ts).
import { defineServer } from "../../netlify/lib/sources";
import { icloudAdapter } from "../_shared/apple/adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: icloudAdapter });
