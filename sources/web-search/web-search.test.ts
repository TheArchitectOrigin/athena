// The built-in web search against the web search contract kit (lib/capabilities/search.test-kit.ts).
import { webSearchContract } from "../../lib/capabilities/search.test-kit";
import manifest from "./manifest";
import server from "./server";

webSearchContract("Claude web search", { manifest, implementation: server.capabilities!["search.web"]! });
