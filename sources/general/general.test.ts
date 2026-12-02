// The general source's lists: one made-up line each in receipts.ts, embeds.ts, saved-kinds.ts and directions.ts, read
// end to end the way a manifest's own are. Each line is added before the registry is read, as if it were in the file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMBEDS } from "./embeds";
import { RECEIPTS } from "./receipts";
import { SAVED_KINDS } from "./saved-kinds";
import { DIRECTIONS } from "./directions";

process.env.ATHENA_DATA_KEY ??= "33".repeat(32);

RECEIPTS.push({ from: "rides.example.com", kind: "ride", name: "Example Rides" });
RECEIPTS.push({ from: "shop.example.com", kind: "order", name: "Example Shop" });
EMBEDS.push({ provider: "example-video", name: "Example Video", kind: "video", mark: "#5b6cff", frames: ["https://player.example.com"], from: "video.example.com/v/{id}", to: "https://player.example.com/embed/{id}" });
SAVED_KINDS.push({ host: "books.example.com", path: /^\/book\/(\d{13})$/, type: "book", fact: "isbn" });
DIRECTIONS.push({ app: "example-maps", name: "Example Maps", open: (s) => `https://maps.example.com/place?q=${encodeURIComponent(s.query ?? "")}`, directions: (s) => `https://maps.example.com/route?to=${encodeURIComponent(s.at ? `${s.at.lat},${s.at.lng}` : (s.query ?? ""))}` });

const { embedFor, EMBED_FRAME_HOSTS, PROVIDER_NAMES, MAP_APPS, MAP_APP_NAMES, mapAppUrl, directionsUrl, defaultMapApp } = await import("../../lib/embeds");
const { saveReceipt } = await import("../../lib/receipts-save");
const { serviceOf } = await import("../../lib/receipts");
const { detectFromUrl } = await import("../../lib/saved-kinds");
const { renderCsp } = await import("../../scripts/sources-index");
const { openStrict } = await import("../../lib/data-box");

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

test("an embed line: the player, its name, and its host in the CSP's frame-src", () => {
  const e = embedFor("https://video.example.com/v/clip-2048?t=30&utm_source=x")!;
  assert.deepEqual(
    { provider: e.provider, kind: e.kind, embedUrl: e.embedUrl, aspect: e.aspect },
    { provider: "example-video", kind: "video", embedUrl: "https://player.example.com/embed/clip-2048", aspect: 16 / 9 },
    "the path's id carried over, the query string left behind",
  );
  assert.equal(embedFor("https://www.video.example.com/v/clip-2048")?.provider, "example-video", "a subdomain of the host");
  for (const raw of ["https://video.example.com/v/clip-2048/more", "https://video.example.com/w/clip-2048", "https://video.example.com.evil.example/v/clip-2048", "https://video.example.com/v/a%22b"])
    assert.equal(embedFor(raw), null, raw);
  assert.equal(PROVIDER_NAMES["example-video"], "Example Video");
  assert.ok(EMBED_FRAME_HOSTS.includes("https://player.example.com"));
  const toml = renderCsp(readFileSync(join(import.meta.dirname, "..", "..", "netlify.toml"), "utf8"), EMBED_FRAME_HOSTS);
  assert.match(toml, /frame-src 'self' blob: [^;"]*https:\/\/player\.example\.com/);
});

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
  assert.deepEqual(m.purchases[0], { retailer: "Example Shop", order_number: "2026-11-04:100245", items: ["Linen Shirt"], ordered_on: "2026-11-04", status: "ordered", status_at: "2026-11-04T10:15:00.000Z", source: "email-digest-personal", source_ref: "email-digest-personal:msg-order-1", confidence: 1 });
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

test("a maps app line: offered in Settings, its links used for Open map and Directions once picked", () => {
  assert.deepEqual(MAP_APPS, ["apple", "google", "osm", "example-maps"]);
  assert.equal(MAP_APP_NAMES["example-maps"], "Example Maps");
  assert.equal(mapAppUrl({ query: "British Museum" }, "example-maps"), "https://maps.example.com/place?q=British%20Museum");
  assert.equal(directionsUrl({ at: { lat: 51.5194, lng: -0.127 }, query: "British Museum" }, "example-maps"), "https://maps.example.com/route?to=51.5194%2C-0.127");
  assert.equal(directionsUrl({}, "example-maps"), null, "nothing to show");
  assert.equal(defaultMapApp("android"), "osm", "a line with no devices is never the default");
});

test("directions to a spot in each maps app, on each kind of device", () => {
  const spot = { at: { lat: 51.5362, lng: -0.1257 }, query: "Dishoom King's Cross" };
  assert.equal(directionsUrl(spot, "apple", "apple"), "maps://?daddr=51.5362%2C-0.1257", "the Maps app on an Apple device");
  assert.equal(directionsUrl({ query: "5 Sample Street, London" }, "apple", "web"), "https://maps.apple.com/?daddr=5+Sample+Street%2C+London");
  assert.equal(directionsUrl(spot, "google", "android"), "https://www.google.com/maps/dir/?api=1&destination=51.5362%2C-0.1257");
  assert.equal(directionsUrl({ query: "British Museum" }, "osm"), "https://www.openstreetmap.org/directions?to=British+Museum");
  assert.equal(directionsUrl({ query: "British Museum" }, "nowhere", "web"), "https://www.openstreetmap.org/directions?to=British+Museum", "an app no line has: this device's default");
});
