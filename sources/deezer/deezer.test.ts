// Deezer's album covers: the match (the same artist, editions and "The" aside, never the blank cover), and the art
// contract on made-up answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { artContract } from "../../lib/capabilities/art.test-kit";
import { art, deezerCoverOf } from "./lookups";
import manifest from "./manifest";

const A = (artist: string, title: string, id: string) => ({ artist: { name: artist }, title, cover_xl: `https://cdn-images.dzcdn.net/images/cover/${id}/1000x1000-000000-80-0-0.jpg` });

test("Deezer: the album that is this one, by the same artist; editions and \"The\" aside; never the blank cover", () => {
  const carrie = [A("Sufjan Stevens", "Carrie & Lowell Live", "live"), A("Sufjan Stevens", "Carrie & Lowell (10th Anniversary Edition)", "tenth")];
  assert.match(deezerCoverOf(carrie, "Sufjan Stevens", "Carrie & Lowell")!, /\/tenth\//, "the edition over the live album");
  assert.match(deezerCoverOf([A("Bicep", "Isles (Deluxe)", "deluxe"), A("Bicep", "Isles", "plain")], "Bicep", "Isles")!, /\/plain\//, "the exact title first");
  assert.match(deezerCoverOf([A("The xx", "xx", "xx")], "xx", "XX")!, /\/xx\//);
  assert.equal(deezerCoverOf([A("Bicep Tribute Band", "Isles", "nope")], "Bicep", "Isles"), null, "another artist's album never");
  assert.equal(deezerCoverOf([A("Bicep", "Something Else", "nope")], "Bicep", "Isles"), null);
  assert.equal(deezerCoverOf([{ artist: { name: "Bicep" }, title: "Isles", cover_xl: "https://cdn-images.dzcdn.net/images/cover//1000x1000-000000-80-0-0.jpg" }], "Bicep", "Isles"), null, "Deezer's blank cover");
  // No title: the artist's first album, as Deezer ranks them.
  assert.match(deezerCoverOf([A("Someone", "Theirs", "x"), A("Burial", "Untrue", "untrue"), A("Burial", "Rival Dealer", "rd")], "Burial")!, /\/untrue\//);
});

artContract("Deezer", {
  manifest,
  implementation: art,
  answer: (u) => {
    const q = u.searchParams.get("q") ?? "";
    if (u.pathname === "/search/album" && q.includes("Isles")) return { data: [A("Bicep", "Isles", "isles")] };
    if (u.pathname === "/search/album" && q === 'artist:"Burial"') return { data: [A("Burial", "Untrue", "untrue")] };
    if (u.pathname === "/search/track" && q.includes("Glue")) return { data: [{ title: "Glue", artist: { name: "Bicep" }, album: A("Bicep", "Bicep", "debut") }] };
    return { data: [] };
  },
  cases: [
    { query: { album: { artist: "Bicep", title: "Isles" } }, expect: "https://cdn-images.dzcdn.net/images/cover/isles/1000x1000-000000-80-0-0.jpg" },
    { query: { album: { artist: "Bicep", title: "Glue", track: true } }, expect: "https://cdn-images.dzcdn.net/images/cover/debut/1000x1000-000000-80-0-0.jpg" },
    { query: { album: { artist: "Burial" } }, expect: "https://cdn-images.dzcdn.net/images/cover/untrue/1000x1000-000000-80-0-0.jpg" },
    { query: { album: { artist: "Nobody Known", title: "Nothing" } }, expect: null },
  ],
});

test("Deezer's busy reply is asked again later", async () => {
  const kit = { json: async () => ({ error: { code: 4 } }) as never, fail: (status: number) => Object.assign(new Error("busy"), { status }) };
  await assert.rejects(art.image({ album: { artist: "Bicep", title: "Isles" } }, kit), (e: { status?: number }) => e.status === 429);
});
