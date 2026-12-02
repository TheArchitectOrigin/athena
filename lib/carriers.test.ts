// Run: npx tsx --test lib/carriers.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { carrierExamples, carrierFromNumber, carrierNamed, carriers, trackingLink } from "./carriers";
import { defineCarrier } from "./capabilities/parcels";
import { readRegion, setOwnerRegion } from "./region";
import { SOURCE_MANIFESTS } from "../sources/index";

const link = (carrier: string, tracking_number: string, tracking_url = "") => trackingLink({ carrier, tracking_number, tracking_url });

test("each carrier builds its own page from the number", () => {
  const cases: Array<[string, string, string]> = [
    ["Royal Mail", "AB 1234 5678 9GB", "https://www.royalmail.com/track-your-item#/tracking-results/AB123456789GB"],
    ["Parcelforce", "pb1234567", "https://www.parcelforce.com/track-trace?trackNumber=PB1234567"],
    ["Evri", "H00A1A0012345678", "https://www.evri.com/track/parcel/H00A1A0012345678"],
    ["DPD", "1550 1234 5678 90", "https://track.dpd.co.uk/parcels/15501234567890"],
    ["DHL", "1234567890", "https://www.dhl.com/gb-en/home/tracking.html?tracking-id=1234567890&submit=1"],
    ["UPS", "1Z999AA10123456784", "https://www.ups.com/track?tracknum=1Z999AA10123456784"],
    ["Amazon", "TBA123456789000", "https://track.amazon.co.uk/tracking/TBA123456789000"],
    ["InPost", "JJD0002233573349", "https://inpost.co.uk/tracking/result?parcel_code=JJD0002233573349"],
    ["FedEx", "123456789012", "https://www.fedex.com/fedextrack/?trknbr=123456789012"],
  ];
  for (const [carrier, number, url] of cases) {
    const got = link(carrier, number);
    assert.equal(got?.url, url, carrier);
    assert.equal(got?.carrier, carrier);
    assert.equal(got?.built, true);
  }
});

test("names as emails write them", () => {
  const names: Array<[string, string]> = [
    ["Royal Mail Tracked 24", "Royal Mail"],
    ["royalmail", "Royal Mail"],
    ["Hermes", "Evri"],
    ["DPD Local", "DPD"],
    ["DHL Parcel UK", "DHL"],
    ["DHL Express", "DHL"],
    ["Amazon Logistics", "Amazon"],
    ["Yodel", "InPost"],
    ["Fed Ex", "FedEx"],
    ["UPS Standard", "UPS"],
    ["ParcelForce Worldwide", "Parcelforce"],
  ];
  for (const [given, name] of names) assert.equal(carrierNamed(given)?.name, name, given);
  assert.equal(carrierNamed("APC Overnight"), null);
  assert.equal(carrierNamed(""), null);
  assert.equal(carrierNamed("Groups"), null);
});

test("a number only one carrier uses finds it without a name", () => {
  assert.equal(carrierFromNumber("1Z999AA10123456784")?.name, "UPS");
  assert.equal(carrierFromNumber("TBA123456789000")?.name, "Amazon");
  assert.equal(carrierFromNumber("ab123456789gb")?.name, "Royal Mail");
  assert.equal(carrierFromNumber("H00A1A0012345678")?.name, "Evri");
  assert.equal(carrierFromNumber("15501234567890")?.name, "DPD");
  assert.equal(carrierFromNumber("JJD000123456789")?.name, "DHL");
  // Could be several carriers: no guess.
  assert.equal(carrierFromNumber("1234567890"), null);
  assert.equal(link("", "1234567890"), null);
  assert.equal(link("", "1Z999AA10123456784")?.url, "https://www.ups.com/track?tracknum=1Z999AA10123456784");
});

test("a given link wins, and only web links count", () => {
  assert.deepEqual(link("Royal Mail", "AB123456789GB", "https://example-shop.com/track/9"), { url: "https://example-shop.com/track/9", carrier: "Royal Mail", built: false });
  assert.equal(link("", "", "evri.com/track/parcel/H1")?.url, "https://evri.com/track/parcel/H1");
  assert.equal(link("Evri", "H00A1A0012345678", "javascript:alert(1)")?.url, "https://www.evri.com/track/parcel/H00A1A0012345678");
  assert.equal(link("", "", "not a link"), null);
});

test("an unknown carrier never borrows another's page", () => {
  assert.equal(link("APC Overnight", "1Z999AA10123456784"), null);
  assert.equal(link("Royal Mail", ""), null);
});

test("numbers are encoded into the link", () => {
  assert.equal(link("Evri", "H00A/../x")?.url, "https://www.evri.com/track/parcel/H00AX");
});

test("an owner in the United Kingdom gets its carriers first, then those that deliver in many countries", () => {
  setOwnerRegion(readRegion("United Kingdom"));
  try {
    assert.deepEqual(
      carriers().map((c) => c.name),
      ["Royal Mail", "DPD", "Evri", "Parcelforce", "InPost", "DHL", "UPS", "FedEx", "Amazon"],
    );
    assert.equal(carrierExamples(), '"Royal Mail", "DPD", "Evri".');
  } finally {
    setOwnerRegion(null);
  }
});

test("an owner elsewhere gets only the carriers that deliver there, and their own country's pages", () => {
  setOwnerRegion(readRegion("Germany"));
  try {
    assert.deepEqual(
      carriers().map((c) => c.name),
      ["DHL", "UPS", "FedEx", "Amazon"],
    );
    assert.equal(carrierExamples(), '"DHL", "UPS", "FedEx".');
    assert.equal(link("DHL", "JJD0123456789")?.url, "https://www.dhl.com/global-en/home/tracking.html?tracking-id=JJD0123456789&submit=1");
    assert.equal(link("Amazon", "TBA123456789000")?.url, "https://track.amazon.com/tracking/TBA123456789000");
    // Named outright, a carrier from another country still links; its number alone isn't guessed.
    assert.equal(link("Royal Mail", "AB123456789GB")?.url, "https://www.royalmail.com/track-your-item#/tracking-results/AB123456789GB");
    assert.equal(link("", "AB123456789GB"), null);
  } finally {
    setOwnerRegion(null);
  }
});

test("an owner in the United States gets USPS first, then the carriers that deliver in many countries", () => {
  setOwnerRegion(readRegion("United States"));
  try {
    const names = carriers().map((c) => c.name);
    assert.equal(names[0], "USPS");
    assert.ok(names.includes("UPS") && names.includes("FedEx"));
    assert.ok(!names.some((n) => ["Royal Mail", "Evri", "DPD", "Parcelforce", "InPost"].includes(n)), "no UK-only carriers");
    assert.equal(link("", "9400 1000 0000 0000 0000 00")?.url, "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000");
    assert.equal(link("", "EA123456789US")?.carrier, "USPS");
    assert.equal(link("Amazon", "TBA123456789000")?.url, "https://track.amazon.com/tracking/TBA123456789000");
  } finally {
    setOwnerRegion(null);
  }
  setOwnerRegion(readRegion("United Kingdom"));
  try {
    assert.ok(!carriers().some((c) => c.name === "USPS"), "not suggested in the United Kingdom");
    assert.equal(link("USPS", "9400100000000000000000")?.carrier, "USPS", "named outright, it still links");
  } finally {
    setOwnerRegion(null);
  }
});

// A made-up carrier in a made-up folder: a contributor's whole change for a new country.
const NORTHWIND = defineCarrier({
  id: "northwind-parcels",
  order: 100,
  regions: ["NL"],
  carrier: {
    name: "Northwind Parcels",
    aliases: /^northwind/,
    shape: /^NW\d{10}NL$/,
    link: (n) => `https://parcels.example.com/track/${encodeURIComponent(n)}`,
  },
});
const WITH_NORTHWIND = [...SOURCE_MANIFESTS, NORTHWIND];

test("a new country's carrier is one folder: suggested to an owner there, and its link built, with no other change", () => {
  setOwnerRegion(readRegion("Netherlands"));
  try {
    assert.deepEqual(
      carriers(WITH_NORTHWIND).map((c) => c.name),
      ["Northwind Parcels", "DHL", "UPS", "FedEx", "Amazon"],
    );
    assert.deepEqual(trackingLink({ carrier: "Northwind Parcels Express", tracking_number: "nw 0123456789 nl" }, WITH_NORTHWIND), {
      url: "https://parcels.example.com/track/NW0123456789NL",
      carrier: "Northwind Parcels",
      built: true,
    });
    assert.equal(trackingLink({ tracking_number: "NW0123456789NL" }, WITH_NORTHWIND)?.carrier, "Northwind Parcels", "its number alone, in its country");
  } finally {
    setOwnerRegion(null);
  }
  setOwnerRegion(readRegion("United Kingdom"));
  try {
    assert.ok(!carriers(WITH_NORTHWIND).some((c) => c.name === "Northwind Parcels"), "not suggested elsewhere");
    assert.equal(trackingLink({ tracking_number: "NW0123456789NL" }, WITH_NORTHWIND), null);
    assert.equal(trackingLink({ carrier: "Northwind", tracking_number: "NW0123456789NL" }, WITH_NORTHWIND)?.url, "https://parcels.example.com/track/NW0123456789NL", "named outright, it still links");
  } finally {
    setOwnerRegion(null);
  }
});

test("every carrier in the registry runs the contract kit in its own folder", () => {
  for (const m of SOURCE_MANIFESTS.filter((x) => x.capabilities.parcels)) assert.ok(existsSync(join(import.meta.dirname, "..", "sources", m.id, `${m.id}.test.ts`)), `sources/${m.id}/${m.id}.test.ts`);
});
