// MusicBrainz: the artist that matches, tags by votes, and the genres contract on made-up answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { genresContract } from "../../lib/capabilities/genres.test-kit";
import { genres, mbPhrase, musicbrainzGenres } from "./lookups";
import manifest from "./manifest";

test("MusicBrainz: the best-scoring name or alias match, tags by votes, no zero votes", () => {
  const artists = [
    { name: "Radical Bicep", score: 76, tags: [{ name: "metal", count: 9 }] },
    { name: "Bicep", score: 100, tags: [{ name: "house", count: 1 }, { name: "electronic", count: 3 }, { name: "nope", count: 0 }] },
  ];
  assert.deepEqual(musicbrainzGenres(artists, "bicep"), ["electronic", "house"]);
  assert.deepEqual(musicbrainzGenres([{ name: "クルアンビン", score: 95, aliases: [{ name: "Khruangbin" }], tags: [{ name: "funk", count: 1 }] }], "Khruangbin"), ["funk"]);
  // A low score isn't trusted, even with the name.
  assert.equal(musicbrainzGenres([{ name: "Bicep", score: 60, tags: [{ name: "house", count: 1 }] }], "Bicep"), null);
  assert.equal(mbPhrase('The "Best" \\ Band'), '"The \\"Best\\" \\\\ Band"');
});

genresContract("MusicBrainz", {
  manifest,
  implementation: genres,
  answer: (u) => (u.searchParams.get("query") === 'artist:"Bicep"' ? { artists: [{ name: "Bicep", score: 100, tags: [{ name: "House", count: 2 }, { name: "electronic", count: 5 }] }] } : { artists: [] }),
  cases: [
    { artist: "Bicep", expect: ["electronic", "house"] },
    { artist: "Nobody Known", expect: null },
  ],
});
