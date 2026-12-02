// Run: npx tsx --test sources/starling/adapter.test.ts
// Starling through the transactions contract kit (lib/capabilities/transactions.test-kit.ts), with fetch stubbed and
// made-up fixtures (netlify/lib/connectors/fixtures/life-recorded.ts). The adapter's own tests are in life-direct.test.ts.
import { afterEach, beforeEach } from "node:test";
import type { Connector } from "../../lib/connectors";
import { transactionsContract } from "../../lib/capabilities/transactions.test-kit";
import { lifeRetryWaits } from "../../netlify/lib/connectors/lifelog-b-http";
import * as F from "../../netlify/lib/connectors/fixtures/life-recorded";
import { openStarling, starlingTransactions } from "./adapter";
import manifest from "./manifest";

const connector = { id: "starling1", name: "Starling", provider: "starling", auth_type: "token", url: manifest.url, scope: "", oauth: {} } as Connector;
// A card payment in yen: whole yen, no minor digits.
const TOKYO = { ...F.STARLING_FEED.feedItems[0], feedItemUid: "f-006", transactionTime: "2026-11-06T11:00:00.000Z", amount: { currency: "JPY", minorUnits: 1200 }, counterPartyName: "Ichiran" };
const MANDATES = { mandates: [{ uid: "m-1", status: "LIVE", originatorName: "Thames Water", lastPayment: { lastDate: "2026-11-01", lastAmount: { currency: "GBP", minorUnits: 4150 } } }, { uid: "m-2", status: "CANCELLED", originatorName: "Old Gym" }] };

beforeEach(() => {
  lifeRetryWaits.ms = [1, 1];
});
afterEach(() => F.unstub());

transactionsContract("Starling", {
  manifest,
  implementation: starlingTransactions,
  today: "2026-11-07",
  open: () => openStarling(connector, { token: "eyJ.pat" }, "Europe/London"),
  fixtures: () =>
    F.stub(
      F.at("api.starlingbank.com", "/api/v2/accounts", F.STARLING_ACCOUNTS),
      F.at("api.starlingbank.com", "/api/v2/direct-debit/mandates", MANDATES),
      (url) => (url.pathname.includes("/transactions-between") ? { body: { feedItems: [...F.STARLING_FEED.feedItems, TOKYO] } } : undefined),
    ),
  refused: () => F.stub(F.at("api.starlingbank.com", "/api/v2/accounts", F.STARLING_UNAUTH, 401), (url) => (url.pathname.includes("/transactions-between") ? { status: 401, body: F.STARLING_UNAUTH } : undefined)),
  window: { after: "2026-11-06", before: "2026-11-08", ids: ["f-001", "f-002", "f-006"] },
});
