// Run: npx tsx --test sources/octopus/tariffs.test.ts
// Octopus's tariff codes and rate rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rateAt } from "../../lib/tariff";
import { productOf, ratesOf } from "./tariffs";

const s = (iso: string) => Math.floor(Date.parse(iso) / 1000);

test("product codes come out of tariff codes", () => {
  assert.equal(productOf("E-1R-AGILE-FLEX-22-11-25-C"), "AGILE-FLEX-22-11-25");
  assert.equal(productOf("G-1R-VAR-22-11-01-N"), "VAR-22-11-01");
  assert.equal(productOf("E-2R-VAR-22-11-01-A"), "VAR-22-11-01");
});

test("rates: direct debit wins over the other price; open-ended to; oldest first", () => {
  const r = ratesOf([
    { value_inc_vat: 27.5, valid_from: "2026-10-01T00:00:00Z", valid_to: null, payment_method: "NON_DIRECT_DEBIT" },
    { value_inc_vat: 26, valid_from: "2026-10-01T00:00:00Z", valid_to: null, payment_method: "DIRECT_DEBIT" },
    { value_inc_vat: 24, valid_from: "2026-07-01T00:00:00Z", valid_to: "2026-10-01T00:00:00Z", payment_method: "DIRECT_DEBIT" },
  ]);
  assert.deepEqual(r, [[s("2026-07-01T00:00:00Z"), s("2026-10-01T00:00:00Z"), 24], [s("2026-10-01T00:00:00Z"), 0, 26]]);
  assert.equal(rateAt(r, s("2026-06-30T23:00:00Z")), null, "before the first price: none");
  assert.equal(rateAt(r, s("2026-08-01T00:00:00Z")), 24);
  assert.equal(rateAt(r, s("2027-08-01T00:00:00Z")), 26);
});
