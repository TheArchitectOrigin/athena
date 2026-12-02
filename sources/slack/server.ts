// Slack: the chat.drafts port (sources/slack/drafts.ts), loaded when a draft needs it.
import { defineServer } from "../../netlify/lib/sources";
import manifest from "./manifest";

export default defineServer(manifest, {
  capabilities: {
    "chat.drafts": { port: () => import("./drafts").then((m) => m.slackPort) },
  },
});
