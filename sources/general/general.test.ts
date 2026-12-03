// The general source's lists: one made-up line each in receipts.ts and saved-kinds.ts, read end to end the way a
// manifest's own are. Each line is added before the registry is read, as if it were in the file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RECEIPTS } from "./receipts";
import { SAVED_KINDS } from "./saved-kinds";

process.env.ATHENA_DATA_KEY ??= "33".repeat(32);

RECEIPTS.push({ from: "rides.example.com", kind: "ride", name: "Example Rides" });
RECEIPTS.push({ from: "shop.example.com", kind: "order", name: "Example Shop" });
SAVED_KINDS.push({ host: "books.example.com", path: /^\/book\/(\d{13})$/, type: "book", fact: "isbn" });

const { saveReceipt } = await import("#lib/receipts-save");
const { serviceOf } = await import("#lib/receipts");
const { detectFromUrl } = await import("#lib/saved-kinds");
const { openStrict } = await import("#lib/data-box");

type Store = NonNullable<Parameters<typeof saveReceipt>[1]["store"]>;

function memoryStore() {
  const entries: unknown[] = [];
  const purchases: unknown[] = [];
  const sealed = new Map<string, string>();
  const store: Store = {
    places: async () => [],
    writeEntries: async (items) => {
      entries.push(...items);
      return { created: items.length, updated: 0, unchanged: 0, skipped: 0, folded: 0, new_days: [], changed_days: [], outcomes: [] };
    },
    savePurchase: async (input) => {
      purchases.push(input);
      return { action: "created", purchase: { id: "p1", status: input.status } as never };
    },
    readSealed: async (domain, source, day) => sealed.get(`${domain}/${source}/${day}`) ?? null,
    writeSealed: async (row) => void sealed.set(`${row.domain}/${row.source}/${row.day}`, row.ciphertext),
  };
  return { store, entries, purchases, sealed };
}

test("a ride sender line: a Day entry from the email, the fare sealed", async () => {
  const email = {
    id: "msg-ride-1",
    from: "Example Rides <receipts@mail.rides.example.com>",
    subject: "Your ride on 6 November 2026",
    date: "2026-11-06T22:40:00Z",
    text: "Thanks for riding with Example Rides\nRide ID: EXR-20481\n6 November 2026\n22:05 | Riverside Market, London\n22:31 | Sample Lane, London\nTotal £11.20",
  };
  assert.equal(serviceOf(email), "examplerides");
  const m = memoryStore();
  const r = await saveReceipt(email, { tz: "Europe/London", source: "email-digest-personal", sourceRef: "email-digest-personal:msg-ride-1", store: m.store });
  assert.equal(r.action, "saved");
  assert.equal(r.service, "Example Rides");
  assert.deepEqual(r.entry, { title: "Ride from Riverside Market", subtitle: "22:05 · 26 min", action: "created" });
  assert.equal((m.entries[0] as { entry: { source: string } }).entry.source, "examplerides");
  const amounts = JSON.parse(openStrict(m.sealed.get("finance/receipts/2026-11-06")!));
  assert.deepEqual(amounts["examplerides:EXR-20481"], { service: "examplerides", type: "ride", minor: 1120, currency: "GBP" });
});

// Six digits: the order number carries its day (lib/receipts.ts entryRef).
test("an order sender line: a purchase with its items, the total sealed, no Day entry", async () => {
  const email = {
    id: "msg-order-1",
    from: "Example Shop <orders@shop.example.com>",
    subject: "Your order is confirmed",
    date: "2026-11-04T10:15:00Z",
    text: "Thanks for your order.\nOrder number: 100245\n1x Linen Shirt £35.00\nDelivery £4.95\nTotal £39.95",
  };
  const m = memoryStore();
  const r = await saveReceipt(email, { tz: "Europe/London", source: "email-digest-personal", sourceRef: "email-digest-personal:msg-order-1", store: m.store });
  assert.equal(r.type, "order");
  assert.equal(r.entry, undefined);
  assert.deepEqual(m.purchases[0], { retailer: "Example Shop", order_number: "2026-11-04:100245", items: ["Linen Shirt"], ordered_on: "2026-11-04", status: "ordered", status_at: "2026-11-04T10:15:00.000Z", source: "email-digest-personal", source_ref: "email-digest-personal:msg-order-1", confidence: 1, provenance: { source_id: "general", connector_id: null, via: "email" } });
  const amounts = JSON.parse(openStrict(m.sealed.get("finance/receipts/2026-11-04")!));
  assert.deepEqual(amounts["exampleshop:2026-11-04:100245"], { service: "exampleshop", type: "order", minor: 3995, currency: "GBP" });
});

test("a sender with no order number or ride id isn't a receipt", async () => {
  const r = await saveReceipt(
    { id: "msg-3", from: "Example Shop <news@shop.example.com>", subject: "New in this week", date: "2026-11-04T10:15:00Z", text: "Twenty new shirts. From £35.00" },
    { tz: "Europe/London", source: "email-digest-personal", sourceRef: "x", store: memoryStore().store },
  );
  assert.equal(r.action, "not_a_receipt");
});

test("a saved-kind line: the type and the fact from the path", () => {
  assert.deepEqual(detectFromUrl("https://books.example.com/book/9780000000002"), { type: "book", facts: { isbn: "9780000000002" } });
  assert.equal(detectFromUrl("https://books.example.com/book/9780000000003"), null, "not an ISBN: the line doesn't match");
});
