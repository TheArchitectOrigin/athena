// TMDB: its key in a parameter or a header, what its details say, and the art and metadata contracts on made-up
// answers, with a made-up key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { artContract } from "../../lib/capabilities/art.test-kit";
import { metadataContract } from "../../lib/capabilities/metadata.test-kit";
import { art, metadata, tmdbAuth, tmdbMeta } from "./lookups";
import { tmdbKeys } from "./key";
import manifest from "./manifest";

const KEY = "0123456789abcdef0123456789abcdef";
tmdbKeys.key = async () => KEY;

test("TMDB: a v3 key goes as a parameter, a v4 token as a bearer header", () => {
  assert.deepEqual(tmdbAuth("0123456789abcdef0123456789abcdef"), { params: { api_key: "0123456789abcdef0123456789abcdef" }, headers: {} });
  assert.deepEqual(tmdbAuth("eyJhbGciOiJIUzI1NiJ9.x.y"), { params: {}, headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.x.y" } });
});

test("TMDB: what a film's or show's details say", () => {
  assert.deepEqual(tmdbMeta({ genres: [{ name: "Comedy" }, { name: "Family" }], runtime: 97, release_date: "2003-11-07", keywords: { keywords: [{ name: "christmas" }, { name: "elf" }] } }), { year: 2003, minutes: 97, genres: ["Comedy", "Family"], themes: ["christmas"] });
  assert.deepEqual(tmdbMeta({ genres: [{ name: "Drama" }], episode_run_time: [58], first_air_date: "2022-02-18", keywords: { results: [{ name: "office" }] } }), { year: 2022, minutes: 58, genres: ["Drama"] });
});

const answer = (u: URL) => {
  if (u.searchParams.get("api_key") !== KEY) return { status_message: "no key" };
  const q = u.searchParams.get("query");
  if (u.pathname === "/3/search/movie" && q === "Elf") return { results: [{ id: 10719, poster_path: "/elf.jpg" }] };
  if (u.pathname === "/3/search/tv" && q === "Severance") return { results: [{ id: 95396, poster_path: "/sev.jpg" }] };
  if (u.pathname === "/3/movie/10719") return { genres: [{ name: "Comedy" }], runtime: 97, release_date: "2003-11-07", keywords: { keywords: [{ name: "christmas" }] } };
  if (u.pathname === "/3/tv/95396") return { genres: [{ name: "Drama" }], episode_run_time: [55], first_air_date: "2022-02-18", keywords: { results: [] } };
  return { results: [] };
};

artContract("TMDB", {
  manifest,
  implementation: art,
  answer,
  cases: [
    { query: { film: { title: "Elf", year: 2003 } }, expect: "https://image.tmdb.org/t/p/w780/elf.jpg" },
    { query: { show: { title: "Severance" } }, expect: "https://image.tmdb.org/t/p/w780/sev.jpg" },
    { query: { film: { title: "Nothing Known" } }, expect: null },
  ],
});

metadataContract("TMDB", {
  manifest,
  implementation: metadata,
  answer,
  cases: [
    { query: { kind: "film", title: "Elf", year: 2003 }, expect: { year: 2003, minutes: 97, genres: ["Comedy"], themes: ["christmas"] } },
    { query: { kind: "show", title: "Severance" }, expect: { year: 2022, minutes: 55, genres: ["Drama"] } },
    { query: { kind: "film", title: "Nothing Known" }, expect: null },
  ],
});

test("TMDB without a key isn't ready, and asks nothing", async () => {
  tmdbKeys.key = async () => null;
  try {
    assert.equal(await art.ready!(), false);
    assert.equal(await metadata.ready!(), false);
  } finally {
    tmdbKeys.key = async () => KEY;
  }
});
