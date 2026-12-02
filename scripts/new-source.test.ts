// Run: npx tsx --test scripts/new-source.test.ts
// `npm run new:source` into a copy of the repository: an OAuth source, a public one and one set up in Settings each
// typecheck and pass the registry, purity and hosts tests as they're made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fromFlags, parseFlags, problems } from "./new-source";

const ROOT = join(import.meta.dirname, "..");

test("flags read as a source, and wrong answers say what's wrong", () => {
  const o = fromFlags(parseFlags(["--id", "example-feed", "--label=Example Feed", "--category", "travel", "--regions", "gb, ie", "--connect", "public", "--host", "api.feed.example.com", "--capabilities", "weather,geocode"]));
  assert.deepEqual(o.regions, ["GB", "IE"]);
  assert.deepEqual(o.capabilities, ["weather", "geocode"]);
  assert.deepEqual(problems({ ...o, tagline: "x" }, new Set()), []);
  assert.deepEqual(problems({ ...o, tagline: "x" }, new Set(["example-feed"])), ["--id: sources/example-feed/ is already there"]);
  const wrong = problems({ id: "Feed2", label: "", category: "nope" as never, regions: ["gb"], connect: "public", capabilities: ["teleport" as never], hosts: ["https://x"] }, new Set());
  assert.equal(wrong.length, 6, wrong.join("\n"));
  assert.match(problems({ ...o, connect: "mcp", hosts: [] }, new Set()).join(), /--url/);
});

const SOURCES = [
  ["--id", "example-rides", "--label", "Example Rides", "--category", "travel", "--regions", "GB", "--connect", "oauth", "--host", "api.rides.example.com", "--capabilities", "transactions,places"],
  ["--id", "example-sky", "--label", "Example Sky", "--category", "other", "--regions", "*", "--connect", "public", "--host", "api.sky.example.com", "--capabilities", "weather,geocode"],
  ["--id", "example-voice", "--label", "Example Voice", "--category", "other", "--regions", "*", "--connect", "settings", "--host", "api.voice.example.com", "--capabilities", "voice.speak"],
];

test("new:source makes an OAuth, a public and a settings source that typecheck and pass the registry, purity and hosts tests", { timeout: 600_000 }, () => {
  const copy = mkdtempSync(join(tmpdir(), "athena-new-source-"));
  try {
    for (const p of ["lib", "netlify", "sources", "scripts", "regions", "app/src", "tsconfig.json", "package.json", "netlify.toml"]) cpSync(join(ROOT, p), join(copy, p), { recursive: true });
    symlinkSync(join(ROOT, "node_modules"), join(copy, "node_modules"), "dir");
    const run = (args: string[]) => execFileSync(process.execPath, ["--import", "tsx", ...args], { cwd: copy, encoding: "utf8", stdio: "pipe" });

    for (const flags of SOURCES) run(["scripts/new-source.ts", "--yes", ...flags]);
    const ids = SOURCES.map((f) => f[1]);
    for (const id of ids) {
      for (const f of ["manifest.ts", "mark.ts", "server.ts", `${id}.test.ts`]) assert.ok(existsSync(join(copy, "sources", id, f)), `sources/${id}/${f}`);
      assert.match(readFileSync(join(copy, "sources/index.ts"), "utf8"), new RegExp(`from "\\./${id}/manifest"`), `${id} is in sources/index.ts`);
    }
    assert.ok(existsSync(join(copy, "sources/example-rides/adapter.ts")), "an OAuth source has an adapter");
    assert.match(readFileSync(join(copy, "sources/example-sky/example-sky.test.ts"), "utf8"), /weatherContract\(/, "the test runs the contract kit");
    assert.match(readFileSync(join(copy, "sources/example-voice/server.ts"), "utf8"), /settings: SettingsServer/, "a settings source checks its key");

    // The new folders and everything they reach, under the repository's own compiler settings.
    writeFileSync(join(copy, "tsconfig.new.json"), JSON.stringify({ extends: "./tsconfig.json", include: [...ids.map((id) => `sources/${id}/**/*.ts`), "sources/index.ts", "sources/server.ts", "sources/marks.ts"] }));
    try {
      execFileSync(process.execPath, [join(ROOT, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", "tsconfig.new.json"], { cwd: copy, encoding: "utf8", stdio: "pipe" });
    } catch (e) {
      assert.fail(`typecheck: ${(e as { stdout?: string }).stdout}`);
    }
    try {
      run(["--test", "lib/sources/sources.test.ts", "lib/sources/pure.test.ts", "lib/sources/hosts.test.ts"]);
    } catch (e) {
      assert.fail(`registry, purity and hosts tests: ${(e as { stdout?: string }).stdout?.split("\n").filter((l) => /^not ok|error|\+ |Error/.test(l)).join("\n")}`);
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
