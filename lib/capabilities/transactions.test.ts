// Run: npx tsx --test lib/capabilities/transactions.test.ts
// The transactions contract: units from Intl (never ÷100, never pounds by default), records, and the registry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf } from "../../netlify/lib/sources";
import { formatMinor, isCurrency, minorDigits, moneyTxnProblem, parseMinor, toMajor, toMinor, transactionsCapabilityProblems } from "./transactions";
import { isHomeProvider, isSealedSync } from "./home";
import { exactMoney } from "../recurring";
import { money } from "../money";
import "./transactions.server";

test("minor units come from the currency: two for GBP and EUR, none for JPY, three for KWD", () => {
  assert.deepEqual(["GBP", "EUR", "JPY", "KWD"].map(minorDigits), [2, 2, 0, 3]);
  assert.equal(toMajor(1234, "EUR"), 12.34);
  assert.equal(toMajor(1234, "JPY"), 1234);
  assert.equal(toMinor(12.34, "EUR"), 1234);
  assert.equal(toMinor(1200, "JPY"), 1200);
  assert.equal(isCurrency("EUR"), true);
  assert.equal(isCurrency("ABC"), false);
  assert.equal(isCurrency("eur"), false);
});

test("EUR and JPY amounts format in their own currency", () => {
  assert.equal(formatMinor(1250, "EUR"), "€12.50");
  assert.equal(formatMinor(1200, "JPY"), "JP¥1,200");
  assert.equal(formatMinor(123456, "EUR", { whole: true }), "€1,235");
  assert.equal(money(450, "EUR"), "€4.50");
  assert.equal(money(4250, "EUR"), "€43");
  assert.equal(money(1200, "JPY"), "JP¥1,200");
  assert.equal(money(8, "JPY"), "JP¥8");
  assert.equal(exactMoney(1199, "EUR"), "€11.99");
  assert.equal(exactMoney(16800, "EUR"), "€168");
  assert.equal(exactMoney(1500, "JPY"), "JP¥1,500");
  assert.equal(formatMinor(1250, "KWD").replace(/\s/g, " "), "KWD 1.250");
  assert.equal(parseMinor("€12,50", "EUR"), 1250);
  assert.equal(parseMinor("1,200", "JPY"), 1200);
  assert.equal(parseMinor("12.5", "JPY"), null);
});

test("a record is refused when it's money in, has no currency, or isn't whole minor units", () => {
  const ok = { id: "t1", at: "2026-11-06T12:00:00Z", amount: 450, currency: "EUR", category: "eating_out" };
  assert.equal(moneyTxnProblem(ok), null);
  assert.match(moneyTxnProblem({ ...ok, amount: -450 })!, /amount/);
  assert.match(moneyTxnProblem({ ...ok, amount: 4.5 })!, /amount/);
  assert.match(moneyTxnProblem({ ...ok, currency: undefined })!, /currency/);
  assert.match(moneyTxnProblem({ ...ok, at: "2026-11-06 12:00" })!, /ISO/);
  assert.match(moneyTxnProblem({ ...ok, kind: "standing_order" })!, /kind/);
  assert.match(moneyTxnProblem({ ...ok, balance: 100 })!, /unknown field balance/);
});

test("a manifest says how it pages and how history arrives", () => {
  assert.deepEqual(transactionsCapabilityProblems({ paging: "cursor", history: "once" }), []);
  assert.deepEqual(transactionsCapabilityProblems({ paging: "window", window_days: 90, history: "steps", history_months: 24, mandates: false }), []);
  assert.match(transactionsCapabilityProblems({ paging: "window", history: "once" }).join(), /window_days/);
  assert.match(transactionsCapabilityProblems({ currency: "GBP", paging: "cursor", history: "once" }).join(), /unknown field currency/);
  assert.match(transactionsCapabilityProblems({}).join(), /paging/);
});

test("every bank in the registry implements transactions, and is read by Athena itself", () => {
  const banks = SOURCE_MANIFESTS.filter((m) => m.connections.some((c) => (c.provides as readonly string[]).includes("transactions")));
  assert.ok(banks.length >= 2);
  for (const m of banks) {
    assert.deepEqual(transactionsCapabilityProblems(m.capabilities.transactions), [], m.id);
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === m.id), "transactions"), `${m.id}: sources/${m.id}/server.ts implements transactions`);
    assert.ok(isSealedSync(m.id) && isHomeProvider(m.id), `${m.id} is sealed and read by Home`);
  }
  for (const s of SOURCE_SERVERS) if (capabilityOf(s, "transactions")) assert.ok(banks.some((m) => m.id === s.id), `${s.id} implements transactions without providing it`);
  assert.equal(isSealedSync("spotify"), false);
});
