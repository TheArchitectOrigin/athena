// Starling: what the owner spent and where, with a personal token (./adapter.ts). Never offered to Claude.
import { defineSource } from "../../lib/sources/types";
import type { TransactionsCapability } from "../../lib/capabilities/transactions";
import { MONEY_SEALED } from "../_shared/copy";

export const STARLING_API_URL = "https://api.starlingbank.com/api/v2";
export const STARLING_SCOPES = ["account:read", "transaction:read"];

export default defineSource({
  id: "starling",
  label: "Starling",
  tagline: "What you spent and where",
  icon: "wallet",
  category: "money",
  order: 840,
  regions: ["GB"],
  hosts: ["api.starlingbank.com"],
  url: STARLING_API_URL,
  auth: "token",
  connections: [{ id: "token", auth: "token", via: "direct", provides: ["transactions"] }],
  capabilities: { transactions: { paging: "window", window_days: 31, history: "steps", history_months: 24, mandates: true } satisfies TransactionsCapability },
  scope: STARLING_SCOPES.join(" "),
  aliases: ["bank", "spending", "card"],
  readTools: ["feed", "mandates"],
  recipes: ["home"],
  saves: [{ title: "What you spent and where", sub: "Each day's payments, for Money and your regular payments" }],
  savesTo: "Money",
  setup: {
    minutes: 3,
    steps: [
      { title: "Sign in at developer.starlingbank.com", sub: "With your Starling account.", open: "https://developer.starlingbank.com/" },
      { title: "Open Personal Access, then make a token", sub: "Tick account:read, transaction:read and mandate:read, nothing else. mandate:read lets Athena tell your bills apart." },
    ],
    paste: { title: "Paste the token here", sub: "It doesn't expire. Delete it in Starling's portal to stop Athena reading." },
  },
  help: MONEY_SEALED,
});
