// Nominatim against the place search contract kit (lib/capabilities/geocode.test-kit.ts), on made-up answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { geocodeContract, kitFetch } from "../../lib/capabilities/geocode.test-kit";
import manifest from "./manifest";
import { GEOCODE } from "./server";
import { NOMINATIM_AGENT, readReverse } from "./api";

const answer = (u: URL) =>
  u.pathname === "/search"
    ? [{ lat: "50.1234", lon: "-4.5678", name: "Exampleton", display_name: "Exampleton, Example County, United Kingdom", address: { country: "United Kingdom" } }]
    : { category: "leisure", type: "park", name: "Example Park", address: { suburb: "Northfield", city: "Exampleton", postcode: "AB1 2CD" } };

geocodeContract("Nominatim", {
  manifest,
  implementation: GEOCODE,
  answer,
  search: { query: "12 Example Street Exampleton", expect: { lat: 50.1234, lng: -4.5678, label: "Exampleton, United Kingdom" } },
  reverse: { lat: 50.12345678, lng: -4.5, expect: { name: "Example Park", town: "Exampleton", address: "AB1 2CD, Exampleton", type: "park" } },
});

test("Nominatim: says what's asking with its own app name, asks for a spot at about a metre, and reads a street as its area", async () => {
  const k = kitFetch(manifest.hosts, answer);
  await GEOCODE.reverse!({ id: "nominatim", values: {}, state: {}, note: async () => undefined }, 50.12345678, -4.5, { fetch: k.f });
  await GEOCODE.search({ id: "nominatim", values: {}, state: {}, note: async () => undefined }, "Exampleton", { fetch: k.f });
  assert.ok(k.agents.every((a) => a === NOMINATIM_AGENT));
  assert.equal(k.urls[0].searchParams.get("lat"), "50.12346");
  assert.deepEqual([...k.urls[1].searchParams.keys()].sort(), ["accept-language", "addressdetails", "format", "limit", "q"]);
  assert.deepEqual(readReverse({ category: "highway", type: "residential", name: "Elm Road", address: { road: "Elm Road", suburb: "Northfield", city: "Exampleton" } }), {
    area: "Northfield",
    town: "Exampleton",
    address: "Elm Road, Exampleton",
    type: "residential",
  });
});
