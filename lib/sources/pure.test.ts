// The manifests (sources/index.ts) are shared by the server, the app and athena-community's docs build, so everything
// they reach, types included, has to be pure: no package but zod, no node: module, no server code. A type a manifest
// needs from server code moves to a pure file (lib/day-types.ts, lib/answer-text.ts) or into the capability's
// *.server.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { resolveLocal } from "#scripts/imports";

const ROOT = join(import.meta.dirname, "..", "..");
// Static imports and re-exports, plus inline type imports (`import("../x").Y`), which reach the same files. A `#`
// specifier (`#lib/dates`) is a file of Athena's own (package.json "imports"), followed like a relative one.
const IMPORT = /^\s*(?:import|export)[^;]*?from\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/gm;


test("everything the manifests reach is pure: no package but zod, no server code", () => {
  const start = join(ROOT, "sources/index.ts");
  const from = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  const problems: string[] = [];
  const chain = (f: string) => {
    const out: string[] = [];
    for (let c: string | null | undefined = f; c; c = from.get(c)) out.unshift(relative(ROOT, c));
    return out.join(" -> ");
  };
  while (queue.length) {
    const f = queue.shift()!;
    for (const m of readFileSync(f, "utf8").matchAll(IMPORT)) {
      const spec = m[1] ?? m[2];
      if (!spec.startsWith(".") && !spec.startsWith("#")) {
        if (spec !== "zod") problems.push(`${chain(f)} imports ${spec}`);
        continue;
      }
      const r = resolveLocal(f, spec);
      if (!r || !r.endsWith(".ts") || from.has(r)) continue;
      from.set(r, f);
      if (/^netlify\//.test(relative(ROOT, r)) || r.endsWith(".server.ts")) problems.push(`${chain(r)} is server code`);
      else queue.push(r);
    }
  }
  assert.deepEqual(problems, [], "move the type to a pure file, or into the capability's *.server.ts");
});
