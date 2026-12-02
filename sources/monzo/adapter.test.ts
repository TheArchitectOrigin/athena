// Run: npx tsx --test sources/monzo/adapter.test.ts
// Monzo through the transactions contract kit (lib/capabilities/transactions.test-kit.ts), with fetch stubbed and
// made-up fixtures (netlify/lib/connectors/fixtures/life-recorded.ts). The adapter's own tests are in life-direct.test.ts.
import { afterEach, beforeEach } from "node:test";
import type { Connector, ConnectorSecrets } from "../../lib/connectors";
import { transactionsContract } from "../../lib/capabilities/transactions.test-kit";
import { lifeRetryWaits } from "../../netlify/lib/connectors/lifelog-b-http";
import * as F from "../../netlify/lib/connectors/fixtures/life-recorded";
import { monzoTransactions, openMonzo } from "./adapter";
import manifest from "./manifest";

const connector = { id: "monzo1", name: "Monzo", provider: "monzo", auth_type: "oauth", url: manifest.url, scope: "", oauth: {} } as Connector;
const secrets = (): ConnectorSecrets => ({
  ownClient: { client_id: "oauth2client_00009", client_secret: "mnzconf.secret" },
  tokens: { access_token: "monzo_access_1", refresh_token: "monzo_refresh_1", expires_in: 21600, obtained_at: Date.now(), approved_at: 1 },
});
// A coffee in Paris the same day: kept in euros, beside the pounds.
const PARIS = { ...F.MONZO_TXNS[0], id: "tx_008", created: "2026-11-06T15:00:00.000Z", amount: -450, currency: "EUR", merchant: { name: "Café de Flore" } };

beforeEach(() => {
  lifeRetryWaits.ms = [1, 1];
});
afterEach(() => F.unstub());

transactionsContract("Monzo", {
  manifest,
  implementation: monzoTransactions,
  today: "2026-11-07",
  open: () => openMonzo(connector, secrets(), { tz: "Europe/London" }),
  fixtures: () => F.stub(F.at("api.monzo.com", "/accounts", F.MONZO_ACCOUNTS), F.at("api.monzo.com", "/transactions", { transactions: [...F.MONZO_TXNS, PARIS] })),
  refused: () => F.stub(F.at("api.monzo.com", "/transactions", F.MONZO_UNAUTH, 400), F.at("api.monzo.com", "/oauth2/token", { error: "invalid_grant" }, 400)),
  window: { after: "2026-11-06", before: "2026-11-08", ids: ["tx_001", "tx_002", "tx_003", "tx_007", "tx_008"] },
});
