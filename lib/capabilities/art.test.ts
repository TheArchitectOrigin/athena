// The art capability end to end, with no core edits: a made-up poster source declared here, as if it were a folder in
// sources/, is tried in its manifest order before TMDB, asks only its own hosts, and its image is fetched from its own
// image host. One that isn't ready is skipped, so TMDB is next.
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { defineSource, type SourceManifest } from "../sources/types";
import { defineServer, type SourceServer } from "../../netlify/lib/sources";
import { artDeps, artTries, artUrlAllowed, fetchTry, lookups, sourceKey } from "../art";
import { artQueryKey, type ArtImplementation } from "./art";
import "./art.server";

const manifest = defineSource({
  id: "example-posters",
  label: "Example Posters",
  tagline: "Film posters",
  icon: "film",
  category: "other",
  order: 100,
  regions: "*",
  hosts: ["api.posters.example.com", "img.posters.example.com"],
  account: false,
  url: "https://api.posters.example.com",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["art"] }],
  capabilities: { art: { kinds: ["film"], images: ["img.posters.example.com"] } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "",
});

let ready = true;
const asked: string[] = [];
const implementation: ArtImplementation = {
  ready: async () => ready,
  async image(q, kit) {
    if (!("film" in q)) return null;
    const found = await kit.json<{ poster?: string }>(`https://api.posters.example.com/find?title=${encodeURIComponent(q.film.title)}`);
    asked.push(q.film.title);
    return found.poster ?? null;
  },
};

(SOURCE_MANIFESTS as SourceManifest[]).push(manifest);
(SOURCE_SERVERS as SourceServer[]).push(defineServer(manifest, { capabilities: { art: implementation } }));

test("a made-up art source is tried in its order, before TMDB, with keys of its own", () => {
  const tries = artTries({ film: { title: "Elf", year: 2003 } });
  assert.deepEqual(
    tries.map((t) => [t.via, t.key]),
    [
      ["example-posters", "example-posters:movie:elf|2003"],
      ["themoviedb", "tmdb:movie:elf|2003"],
    ],
  );
  assert.equal(sourceKey({ film: { title: "Elf", year: 2003 } }), "example-posters:movie:elf|2003", "the first source's key");
  assert.deepEqual(artTries({ show: { title: "Elf" } }).map((t) => t.via), ["themoviedb"], "it only finds films");
  assert.ok(artUrlAllowed("https://img.posters.example.com/elf.png"), "its image host is allowed");
  assert.ok(!artUrlAllowed("https://api.posters.example.com/elf.png"), "its lookup host isn't an image host");
  assert.equal(artQueryKey({ film: { title: "  ELF " } }), "movie:elf|");
});

test("its lookup asks only its own hosts, and its image is fetched from its image host", async () => {
  const png = await sharp({ create: { width: 4, height: 6, channels: 3, background: { r: 9, g: 9, b: 9 } } }).png().toBuffer();
  const fetched: string[] = [];
  artDeps.assertPublic = async () => undefined;
  artDeps.fetch = async (input) => {
    const url = String(input);
    fetched.push(url);
    if (url.startsWith("https://api.posters.example.com/find")) return Response.json({ poster: "https://img.posters.example.com/elf.png" });
    if (url === "https://img.posters.example.com/elf.png") return new Response(new Uint8Array(png));
    return new Response("", { status: 404 });
  };
  const art = new Map((await lookups("art")).map((l) => [l.id, l]));
  assert.deepEqual([...art.keys()].slice(0, 1), ["example-posters"], "lowest order first");
  const [first] = artTries({ film: { title: "Elf" } });
  const bytes = await fetchTry(first, art);
  assert.deepEqual(asked, ["Elf"]);
  assert.deepEqual(fetched, ["https://api.posters.example.com/find?title=Elf", "https://img.posters.example.com/elf.png"]);
  assert.ok(bytes && Buffer.from(png).equals(bytes));

  // An image address on someone else's host is refused, and remembered as no art.
  artDeps.fetch = async (input) => (String(input).includes("/find") ? Response.json({ poster: "https://image.tmdb.org/t/p/w780/elf.jpg" }) : new Response(new Uint8Array(png)));
  assert.equal(await fetchTry(first, art), null);

  // Can't be reached: thrown, so it's asked again later.
  artDeps.fetch = async () => new Response("", { status: 503 });
  await assert.rejects(fetchTry(first, art));
});

test("one that isn't ready isn't asked: its implementation says so", async () => {
  ready = false;
  const [l] = await lookups("art");
  assert.equal(l.id, "example-posters");
  assert.equal(await l.implementation.ready!(), false);
  ready = true;
});
