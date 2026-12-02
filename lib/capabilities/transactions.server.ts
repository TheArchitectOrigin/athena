/**
 * The transactions capability's server half: from here on every source whose connections provide `transactions`
 * must hand defineServer a TransactionsImplementation (lib/capabilities/transactions.ts), and a source that doesn't
 * provide it can't. Types only; the driver is syncBank (netlify/lib/connectors/money-sync.ts).
 */
import type { TransactionsImplementation } from "./transactions";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    transactions: TransactionsImplementation;
  }
}

export type { TransactionsImplementation };
