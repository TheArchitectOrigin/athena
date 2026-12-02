// A source's `embeds`, `directions` and `calls`, read end to end: a made-up source is added to the registry before
// it's read, as if it had a folder of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCE_MANIFESTS } from "../sources/index";
import { defineSource, type SourceManifest } from "./sources/types";

(SOURCE_MANIFESTS as SourceManifest[]).push(
  defineSource({
    id: "example-media",
    label: "Example Media",
    tagline: "Made up",
    icon: "note",
    category: "other",
    order: 40_000,
    regions: "*",
    hosts: [],
    account: false,
    url: "",
    auth: "none",
    connections: [{ id: "links", auth: "none", via: "public", provides: [] }],
    capabilities: {},
    scope: "",
    readTools: [],
    recipes: [],
    embeds: [{ provider: "example-video", name: "Example Video", kind: "video", mark: "#5b6cff", frames: ["https://player.example.com"], from: "video.example.com/v/{id}", to: "https://player.example.com/embed/{id}" }],
    directions: [
      {
        app: "example-maps",
        name: "Example Maps",
        open: (s) => `https://maps.example.com/place?q=${encodeURIComponent(s.query ?? "")}`,
        directions: (s) => `https://maps.example.com/route?to=${encodeURIComponent(s.at ? `${s.at.lat},${s.at.lng}` : (s.query ?? ""))}`,
      },
    ],
    calls: ["call.example.com"],
    help: "Made up.",
  }),
);

const { embedFor, EMBED_FRAME_HOSTS, PROVIDER_NAMES, MAP_APPS, MAP_APP_NAMES, mapAppUrl, directionsUrl, defaultMapApp } = await import("./embeds");
const { CALL_LINK } = await import("./call-links");
const { renderCsp } = await import("../scripts/sources-index");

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
  const toml = renderCsp(readFileSync(join(import.meta.dirname, "..", "netlify.toml"), "utf8"), EMBED_FRAME_HOSTS);
  assert.match(toml, /frame-src 'self' blob: [^;"]*https:\/\/player\.example\.com/);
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

test("a call service's hosts: a link with one in it is a join link, wherever it's written", () => {
  const text = "Notes at https://notes.example.com/x and the call at https://call.example.com/j/123-456?pwd=abc for everyone";
  assert.equal(CALL_LINK.exec(text)?.[0], "https://call.example.com/j/123-456?pwd=abc");
  assert.ok(CALL_LINK.test("https://us02web.zoom.us/j/81234567890"), "a source's own `calls` (Zoom's)");
  for (const raw of ["https://meet.google.com/abc-defg-hij", "https://teams.microsoft.com/l/meetup-join/x", "https://teams.live.com/meet/1", "https://facetime.apple.com/join#v=1", "https://example.webex.com/meet/x", "https://whereby.com/room"])
    assert.ok(CALL_LINK.test(raw), raw);
  assert.equal(CALL_LINK.test("http://call.example.com/j/1"), false, "https only");
  assert.equal(CALL_LINK.test("https://notes.example.com/x"), false);
});
