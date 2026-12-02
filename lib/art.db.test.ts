// Art from a made-up source, end to end on Postgres with every migration applied: declared here as if it were a folder
// in sources/, with no change to lib/art.ts. attachArt asks it in its manifest order, before TMDB; skips it while it
// isn't ready; falls to TMDB when it has nothing; keeps what it finds and asks nobody the second time.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/art.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; empties the art tables first.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.ANTHROPIC_API_KEY ??= "test";
}
const skip = !url && "set ATHENA_TEST_DB_URL";

test("a made-up art source is asked in its order, skipped until ready, and its art kept", { skip }, async () => {
  const sharp = (await import("sharp")).default;
  const { qRaw } = await import("./db");
  const { SOURCE_MANIFESTS } = await import("../sources/index");
  const { SOURCE_SERVERS } = await import("../sources/server");
  const { defineSource } = await import("./sources/types");
  const { defineServer } = await import("../netlify/lib/sources");
  const { tmdbKeys } = await import("../sources/themoviedb/key");
  const A = await import("./art");
  await import("./capabilities/art.server");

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
  let ready = false;
  const asked: string[] = [];
  (SOURCE_MANIFESTS as unknown as unknown[]).push(manifest);
  (SOURCE_SERVERS as unknown as unknown[]).push(
    defineServer(manifest, {
      capabilities: {
        art: {
          ready: async () => ready,
          async image(q, kit) {
            if (!("film" in q)) return null;
            asked.push(q.film.title);
            return (await kit.json<{ poster?: string }>(`https://api.posters.example.com/find?title=${encodeURIComponent(q.film.title)}`)).poster ?? null;
          },
        },
      },
    }),
  );

  // A memory blob store, and the outside world stubbed: the made-up service and TMDB.
  const blobs = new Map<string, ArrayBuffer>();
  A.useArtStore(() => ({ set: async (k: string, v: ArrayBuffer) => void blobs.set(k, v), get: async (k: string) => blobs.get(k) ?? null }) as never);
  const png = (r: number) => sharp({ create: { width: 20, height: 30, channels: 3, background: { r, g: 40, b: 60 } } }).png().toBuffer();
  const ours = await png(200);
  const theirs = await png(10);
  const fetched: string[] = [];
  A.artDeps.assertPublic = async () => undefined;
  A.artDeps.fetch = async (input) => {
    const u = new URL(String(input));
    fetched.push(`${u.host}${u.pathname}`);
    if (u.host === "api.posters.example.com") return Response.json(u.searchParams.get("title") === "Elf" ? { poster: "https://img.posters.example.com/elf.png" } : {});
    if (u.href === "https://img.posters.example.com/elf.png") return new Response(new Uint8Array(ours));
    if (u.host === "api.themoviedb.org") return Response.json({ results: [{ id: 1, poster_path: "/x.jpg" }] });
    if (u.href === "https://image.tmdb.org/t/p/w780/x.jpg") return new Response(new Uint8Array(theirs));
    return new Response("", { status: 404 });
  };
  tmdbKeys.key = async () => null;
  await qRaw(`DELETE FROM art_sources`);
  await qRaw(`DELETE FROM art`);

  const entry = (id: string, title: string): import("./art").DayEntryLike => ({ id, kind: "watched", source: "trakt", title });
  // Not ready, and TMDB has no key: nothing is asked, and nothing is remembered as having no art.
  let [elf] = await A.attachDayArt([entry("e1", "Elf")]);
  assert.equal(elf.art, undefined);
  assert.deepEqual([asked, fetched], [[], []]);

  // Ready: asked first, its poster kept.
  ready = true;
  [elf] = await A.attachDayArt([entry("e1", "Elf")]);
  assert.ok(elf.art, "art from the made-up source");
  assert.deepEqual(asked, ["Elf"]);
  assert.deepEqual(fetched, ["api.posters.example.com/find", "img.posters.example.com/elf.png"]);

  // The same film again: from what's kept, nobody asked.
  fetched.length = 0;
  const [again] = await A.attachDayArt([entry("e2", "Elf")]);
  assert.deepEqual(again.art, elf.art);
  assert.deepEqual(fetched, []);

  // One it has nothing for: TMDB, next in order, once it has a key.
  tmdbKeys.key = async () => "0123456789abcdef0123456789abcdef";
  const [dune] = await A.attachDayArt([entry("e3", "Dune")]);
  assert.ok(dune.art && dune.art.id !== elf.art!.id, "TMDB's poster");
  assert.deepEqual(fetched, ["api.posters.example.com/find", "api.themoviedb.org/3/search/movie", "image.tmdb.org/t/p/w780/x.jpg"]);

  await qRaw(`DELETE FROM art_sources`);
  await qRaw(`DELETE FROM art`);
});
