// One order, several parcels (lib/trips.ts savePurchase with lib/purchase-match.ts), against Postgres with every
// migration applied: one confirmation for three things, each shipped on its own with its own tracking number, and the
// carrier's emails, some without the order number. All of it stays one purchase.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/purchase-parcels.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; empties purchases first.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.ANTHROPIC_API_KEY ??= "test";
}
const skip = !url && "set ATHENA_TEST_DB_URL";

const setup = async () => {
  const { qRaw } = await import("./db");
  for (const t of ["purchase_parcels", "purchase_updates", "purchases"]) await qRaw(`DELETE FROM ${t}`);
  await qRaw(`INSERT INTO settings (key, value) VALUES ('timezone', '"Europe/London"') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  return import("./trips");
};

const source = "collect:email";

test("one confirmation, three parcels, the carrier's emails: one purchase", { skip }, async () => {
  const { savePurchase, listPurchases } = await setup();
  const save = (over: Record<string, unknown>) => savePurchase({ retailer: "Example Shop", status: "ordered", source, source_ref: "e", ...over } as never);

  const first = await save({ order_number: "778899", items: ["Kindle Paperwhite", "Desk lamp", "Phone case"], status_at: "2026-11-18T10:00:00Z" });
  assert.equal(first.action, "created");
  const id = first.purchase!.id;

  // Each thing ships on its own, with its own tracking number, under the same order number.
  const p1 = await save({ order_number: "778899", items: ["Kindle Paperwhite (16 GB)"], status: "dispatched", tracking_number: "TRK0001", carrier: "DPD", status_at: "2026-11-19T08:00:00Z" });
  assert.equal(p1.purchase!.id, id);
  const p2 = await save({ order_number: "778899", items: ["Desk lamp"], status: "dispatched", tracking_number: "TRK0002", carrier: "Evri", status_at: "2026-11-19T15:00:00Z" });
  assert.equal(p2.purchase!.id, id);
  assert.equal(p2.purchase!.tracking_number, "TRK0002", "the latest parcel's tracking number shows");

  // The first parcel's carrier: tracking number only, and the carrier as the shop.
  const d1 = await savePurchase({ retailer: "DPD", tracking_number: "TRK 0001", status: "delivered", status_at: "2026-11-20T12:00:00Z", source, source_ref: "e" });
  assert.equal(d1.action, "updated");
  assert.equal(d1.purchase!.id, id, "an earlier parcel's tracking number still finds the order");

  // The third parcel's carrier email, no order number, names the shop and the thing.
  const d3 = await savePurchase({ retailer: "Example Shop", tracking_number: "TRK0003", items: ["Phone case"], status: "out_for_delivery", status_at: "2026-11-21T07:00:00Z", source, source_ref: "e" });
  assert.equal(d3.purchase!.id, id, "found by shop and item");

  const all = await listPurchases();
  assert.equal(all.length, 1);
  assert.deepEqual(all[0].items, ["Kindle Paperwhite", "Desk lamp", "Phone case"], "no item twice under a longer name");
  assert.equal(all[0].status, "out_for_delivery");
});

test("a carrier's email before the shop's: its purchase folds into the order", { skip }, async () => {
  const { savePurchase, listPurchases, getPurchase } = await setup();
  const order = await savePurchase({ retailer: "Example Shop", order_number: "445566", items: ["Garden hose", "Watering can"], status: "ordered", status_at: "2026-11-10T10:00:00Z", source, source_ref: "a" });
  // Another shop's order is open too, so "the only open order" can't be used.
  await savePurchase({ retailer: "Example Shop", order_number: "445577", items: ["Rake"], status: "ordered", status_at: "2026-11-10T11:00:00Z", source, source_ref: "b" });

  const early = await savePurchase({ retailer: "Royal Mail", tracking_number: "AB123456789GB", status: "dispatched", status_at: "2026-11-11T08:00:00Z", source, source_ref: "c" });
  assert.equal(early.action, "created", "nothing to go on yet");
  assert.notEqual(early.purchase!.id, order.purchase!.id);

  const shop = await savePurchase({ retailer: "Example Shop", order_number: "445566", tracking_number: "AB123456789GB", items: ["Garden hose"], status: "dispatched", status_at: "2026-11-11T09:00:00Z", source, source_ref: "d" });
  assert.equal(shop.purchase!.id, order.purchase!.id);
  assert.equal(await getPurchase(early.purchase!.id, { includeArchived: true }), null, "the carrier's purchase went into the order");
  const all = await listPurchases();
  assert.equal(all.length, 2);
  const merged = all.find((p) => p.id === order.purchase!.id)!;
  assert.equal(merged.status, "dispatched");
  assert.ok(merged.updates.length >= 2, "its timeline came with it");

  // Delivered, from the carrier again: still the one order.
  const done = await savePurchase({ retailer: "Royal Mail", tracking_number: "AB123456789GB", status: "delivered", status_at: "2026-11-12T13:00:00Z", source, source_ref: "e" });
  assert.equal(done.purchase!.id, order.purchase!.id);
});

test("a marketplace seller's name on a later email keeps a long order number's order", { skip }, async () => {
  const { savePurchase, listPurchases } = await setup();
  await savePurchase({ retailer: "Amazon", order_number: "202-1111111-2222222", items: ["USB cable"], status: "ordered", source, source_ref: "a" });
  const later = await savePurchase({ retailer: "Example Seller", order_number: "202-1111111-2222222", status: "dispatched", source, source_ref: "b" });
  assert.equal(later.action, "updated");
  // A short number at another shop is another order.
  await savePurchase({ retailer: "Example Shop", order_number: "1001", status: "ordered", source, source_ref: "c" });
  const other = await savePurchase({ retailer: "Another Shop", order_number: "1001", status: "ordered", source, source_ref: "d" });
  assert.equal(other.action, "created");
  assert.equal((await listPurchases()).length, 3);
});

test("an order the owner added isn't folded away, and owner-changed items stay", { skip }, async () => {
  const { savePurchase, createPurchase, listPurchases } = await setup();
  const mine = await createPurchase({ retailer: "Example Shop", items: ["Bookcase"], tracking_number: "TRK7777" });
  const order = await savePurchase({ retailer: "Example Shop", order_number: "990011", items: ["Bookcase"], status: "ordered", source, source_ref: "a" });
  // The shop's dispatch email names the tracking number the owner typed on their own card.
  await savePurchase({ retailer: "Example Shop", order_number: "990011", tracking_number: "TRK7777", status: "dispatched", source, source_ref: "b" });
  const all = await listPurchases();
  assert.ok(all.some((p) => p.id === mine.purchase.id), "the owner's card stays");
  assert.ok(all.some((p) => p.id === order.purchase!.id));
});

test("two orders packed in one parcel stay two purchases, and the carrier's email moves both", { skip }, async () => {
  const { savePurchase, listPurchases } = await setup();
  const a = await savePurchase({ retailer: "Example Shop", order_number: "660011", items: ["Bath towel"], status: "ordered", status_at: "2026-11-10T10:00:00Z", source, source_ref: "a" });
  const b = await savePurchase({ retailer: "Example Shop", order_number: "660022", items: ["Hand towel"], status: "ordered", status_at: "2026-11-10T11:00:00Z", source, source_ref: "b" });
  // The shop packs both in one box: each order's dispatch email gives the same tracking number.
  await savePurchase({ retailer: "Example Shop", order_number: "660011", tracking_number: "TRK5555", status: "dispatched", status_at: "2026-11-11T09:00:00Z", source, source_ref: "c" });
  await savePurchase({ retailer: "Example Shop", order_number: "660022", tracking_number: "TRK5555", status: "dispatched", status_at: "2026-11-11T09:01:00Z", source, source_ref: "d" });
  assert.equal((await listPurchases()).length, 2, "two orders, not folded together");

  const done = await savePurchase({ retailer: "DPD", tracking_number: "TRK5555", status: "delivered", status_at: "2026-11-12T13:00:00Z", source, source_ref: "e" });
  assert.equal(done.action, "updated");
  const all = await listPurchases();
  assert.equal(all.length, 2);
  for (const id of [a.purchase!.id, b.purchase!.id]) assert.equal(all.find((p) => p.id === id)!.status, "delivered");
  assert.deepEqual(all.find((p) => p.id === b.purchase!.id)!.items, ["Hand towel"], "the other order keeps its own items");
});
