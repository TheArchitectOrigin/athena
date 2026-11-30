// Which saved purchase an order or delivery email is about (lib/purchase-match.ts).
// Run: npx tsx --test lib/purchase-match.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { distinctiveOrder, itemKey, matchPurchase, mergeItems, sameItem, sameParcel, sameShop, strayParcel, type MatchCandidate } from "./purchase-match";

const at = new Date("2026-11-20T09:00:00Z");

function purchase(over: Partial<MatchCandidate> & { id: string }): MatchCandidate {
  return {
    retailer: "Example Shop",
    order_number: "",
    tracking_numbers: [],
    items: [],
    status: "ordered",
    ordered_on: "2026-11-18",
    created_at: "2026-11-18T10:00:00Z",
    archived: false,
    ...over,
  };
}

test("a long order number is one order's own; a short one needs its shop", () => {
  assert.ok(distinctiveOrder("2021234567"));
  assert.ok(distinctiveOrder("W12345678"));
  assert.ok(!distinctiveOrder("1001"));
  assert.ok(!distinctiveOrder("ABCDEFGHIJ"), "no digits");
});

test("shops: both named and the same", () => {
  assert.ok(sameShop("Example Shop", "example-shop.co.uk"));
  assert.ok(!sameShop("", "Example Shop"));
  assert.ok(!sameShop("Example Shop", "DPD"));
});

test("items: the same thing under a longer or shorter name", () => {
  assert.equal(itemKey("Kindle Paperwhite (16 GB, Black)"), "kindle paperwhite");
  assert.ok(sameItem("Kindle Paperwhite", "Kindle Paperwhite (16 GB)"));
  assert.ok(sameItem("Kindle Paperwhite", "Kindle Paperwhite 16GB Black"));
  assert.ok(sameItem("Café table", "cafe table"));
  assert.ok(!sameItem("Socks", "Socks 3 pack"), "one short word isn't enough to be sure");
  assert.ok(sameItem("Backpack", "Backpack 20L"));
  assert.ok(!sameItem("Desk lamp", "Desk"));
  assert.ok(!sameItem("", ""));
  assert.deepEqual(mergeItems(["Kindle Paperwhite", "Kettle"], ["Kindle Paperwhite (16 GB)", "Toaster", "kettle"]), ["Kindle Paperwhite", "Kettle", "Toaster"]);
});

test("rule 1: the same order number, at the same shop or anywhere when it's long", () => {
  const order = purchase({ id: "a", order_number: "202-1234567-1234567", retailer: "Amazon" });
  const short = purchase({ id: "b", order_number: "#1001", retailer: "Example Shop" });
  // A marketplace seller named on a later email.
  assert.equal(matchPurchase({ retailer: "Example Seller", order_number: "202 1234567 1234567", at }, [order, short])?.candidate.id, "a");
  assert.equal(matchPurchase({ retailer: "Example Shop", order_number: "1001", at }, [order, short])?.how, "order");
  assert.equal(matchPurchase({ retailer: "Another Shop", order_number: "1001", items: ["Mug"], at }, [order, short]), null, "a short number at another shop is another order");
  assert.equal(matchPurchase({ retailer: "Example Shop", order_number: "1001-9", at }, [short]), null, "another number at the same shop is another order");
});

test("rule 2: any parcel's tracking number, not only the latest", () => {
  const order = purchase({ id: "a", order_number: "55501234", tracking_numbers: ["TRK0002", "TRK0001"] });
  const hit = matchPurchase({ retailer: "DPD", tracking_number: "trk-0001", at }, [order]);
  assert.equal(hit?.candidate.id, "a");
  assert.equal(hit?.how, "tracking");
});

test("one confirmation, then each item shipped on its own: the parcels find the order by shop and items", () => {
  const order = purchase({ id: "a", order_number: "778899", items: ["Kindle Paperwhite", "Desk lamp", "Phone case"] });
  const other = purchase({ id: "b", order_number: "778800", items: ["Garden hose"] });
  // A carrier's email without the order number, naming one thing.
  const hit = matchPurchase({ retailer: "Example Shop", tracking_number: "TRK1", items: ["Desk Lamp (Grey)"], at }, [order, other]);
  assert.equal(hit?.candidate.id, "a");
  assert.equal(hit?.how, "items");
  // Delivered already doesn't stop the next parcel finding it.
  const settled = { ...order, status: "delivered" as const };
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "TRK2", items: ["Phone case"], at }, [settled])?.candidate.id, "a");
});

test("items: not at another shop, not long after, not when two open orders share it, not archived", () => {
  const order = purchase({ id: "a", order_number: "778899", items: ["Printer ink"] });
  assert.equal(matchPurchase({ retailer: "Another Shop", tracking_number: "T", items: ["Printer ink"], at }, [order]), null);
  assert.equal(matchPurchase({ retailer: "", tracking_number: "T", items: ["Printer ink"], at }, [order]), null, "no shop named");
  const old = { ...order, ordered_on: "2026-06-01" };
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "T", items: ["Printer ink"], at }, [old]), null);
  const again = purchase({ id: "b", order_number: "778900", items: ["Printer ink"] });
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "T", items: ["Printer ink"], at }, [order, again]), null, "ambiguous");
  // One still open beats one that already arrived.
  const arrived = { ...again, status: "delivered" as const };
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "T", items: ["Printer ink"], at }, [order, arrived])?.candidate.id, "a");
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "T", items: ["Printer ink"], at }, [{ ...order, archived: true }]), null);
});

test("an email with its own order number only matches by items an order that has none", () => {
  const fromCarrier = purchase({ id: "a", order_number: "", tracking_numbers: ["TRK1"], items: ["Desk lamp"] });
  const numbered = purchase({ id: "b", order_number: "778899", items: ["Desk lamp"] });
  assert.equal(matchPurchase({ retailer: "Example Shop", order_number: "445566", items: ["Desk lamp"], at }, [numbered]), null, "a different order number is another order");
  assert.equal(matchPurchase({ retailer: "Example Shop", order_number: "445566", items: ["Desk lamp"], at }, [fromCarrier])?.candidate.id, "a");
});

test("a carrier's email naming nothing: the only open order at that shop still waiting for tracking", () => {
  const waiting = purchase({ id: "a", order_number: "778899", items: ["Desk lamp"] });
  const tracked = purchase({ id: "b", order_number: "778800", tracking_numbers: ["TRK9"] });
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "TRK1", at }, [waiting, tracked])?.how, "only_open");
  const another = purchase({ id: "c", order_number: "778801" });
  assert.equal(matchPurchase({ retailer: "Example Shop", tracking_number: "TRK1", at }, [waiting, another]), null, "two waiting");
  assert.equal(matchPurchase({ retailer: "Example Shop", order_number: "990011", at }, [waiting]), null, "an order number of its own is a new order");
});

test("a parcel Athena started from the carrier's email folds into its order", () => {
  const order = purchase({ id: "a", order_number: "778899" });
  const stray = purchase({ id: "b", retailer: "DPD", tracking_numbers: ["TRK1"] });
  const email = { retailer: "Example Shop", order_number: "778899", tracking_number: "TRK1", at };
  assert.equal(strayParcel(email, order, [order, stray])?.id, "b");
  assert.equal(strayParcel(email, order, [order, { ...stray, owners: true }]), null, "one the owner added or edited stays");
  assert.equal(strayParcel(email, order, [order, { ...stray, order_number: "111222" }]), null, "another order number is another order");
  assert.equal(strayParcel(email, order, [order, { ...stray, archived: true }]), null);
  assert.equal(strayParcel({ ...email, tracking_number: undefined }, order, [order, stray]), null);
});

test("two orders packed in one parcel: a carrier's email moves both, an order's own email only itself", () => {
  const a = purchase({ id: "a", order_number: "778899", tracking_numbers: ["TRK1"] });
  const b = purchase({ id: "b", order_number: "778800", tracking_numbers: ["TRK1"] });
  const other = purchase({ id: "c", order_number: "778811", tracking_numbers: ["TRK2"] });
  const carrier = { retailer: "DPD", tracking_number: "TRK1", at };
  const hit = matchPurchase(carrier, [a, b, other])!;
  assert.equal(hit.how, "tracking");
  assert.deepEqual(sameParcel(carrier, hit.candidate, [a, b, other]).map((c) => c.id), ["b"]);
  assert.deepEqual(sameParcel({ ...carrier, order_number: "778899" }, a, [a, b, other]), [], "the shop's email for one order");
  assert.deepEqual(sameParcel(carrier, a, [a, { ...b, archived: true }]), []);
  assert.deepEqual(sameParcel({ ...carrier, tracking_number: undefined }, a, [a, b]), []);
});
