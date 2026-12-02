// Monzo: what the owner spent and where, through their own Monzo app (./adapter.ts). Never offered to Claude.
import { defineSource } from "../../lib/sources/types";
import type { TransactionsCapability } from "../../lib/capabilities/transactions";
import { MONEY_SEALED } from "../_shared/copy";

export const MONZO_API_URL = "https://api.monzo.com";
/** Monzo has no OAuth scopes: an app sees what the owner approves in the Monzo app. */
export const MONZO_SCOPE = "";

export default defineSource({
  id: "monzo",
  label: "Monzo",
  tagline: "What you spent and where",
  icon: "wallet",
  category: "money",
  order: 830,
  regions: ["GB"],
  hosts: ["api.monzo.com"],
  url: MONZO_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["transactions"] }],
  capabilities: { transactions: { paging: "cursor", history: "once" } satisfies TransactionsCapability },
  scope: MONZO_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Monzo",
  clientIdHint: "oauth2client_…",
  aliases: ["bank", "spending", "card"],
  readTools: ["transactions", "pots"],
  recipes: ["home"],
  saves: [{ title: "What you spent and where", sub: "Each day's payments, for Money and your regular payments" }],
  savesTo: "Money",
  setup: {
    minutes: 5,
    steps: [
      { title: "Sign in at developers.monzo.com", sub: "With the email on your Monzo account. Monzo sends a link to it.", open: "https://developers.monzo.com/" },
      { title: "Make a new OAuth client", sub: "Name it Athena, set Confidentiality to Confidential, and paste this redirect URL.", copyRedirect: true },
    ],
    paste: { title: "Paste the client ID and secret here", sub: "Then sign in. Monzo asks you to approve Athena in the Monzo app." },
    heads_up: "For your full history: approve Athena in the Monzo app, turn on Home (or add Monzo to it), then press Run now within 5 minutes. Monzo only shares older payments in those 5 minutes; after that it shares the last 90 days. Monzo also asks you to sign in again every 90 days, and Athena reminds you when it's time.",
  },
  help: MONEY_SEALED,
});
