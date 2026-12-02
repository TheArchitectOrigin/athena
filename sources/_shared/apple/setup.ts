// An app-specific password, for iCloud Calendar and Contacts (app/src/components/setup-steps.ts).
import type { SourceAppMeta } from "../../../lib/sources/types";
import { APP_PASSWORD_SHAPE } from "../../../lib/presets/apple";

export const ICLOUD_APP: SourceAppMeta = {
  keyGuide: {
    steps: [
      { title: "Sign in at appleid.apple.com", sub: "With the Apple ID you use for iCloud.", open: "https://appleid.apple.com/account/manage" },
      { title: "Make an app-specific password", sub: "Under Sign-In and Security, choose App-Specific Passwords, then +. Call it Athena." },
    ],
    heads_up: "One password covers Calendar and Contacts. If you change your Apple ID password, Apple turns this one off, so make another.",
  },
  keyShape: { test: APP_PASSWORD_SHAPE, hint: "Apple shows them as four groups of four letters, like abcd-efgh-ijkl-mnop." },
};
