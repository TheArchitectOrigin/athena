// Starling: its adapter (./adapter.ts), read-only, and the transactions capability (lib/capabilities/transactions.ts).
import { defineServer } from "../../netlify/lib/sources";
import { starlingAdapter, starlingTransactions } from "./adapter";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: starlingAdapter, capabilities: { transactions: starlingTransactions } });
