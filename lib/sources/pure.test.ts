// The manifests (sources/index.ts) are shared by the server, the app and athena-community's docs build, so everything
// they reach, types included, has to be pure: no package but zod, no node: module, no server code. A type a manifest
// needs from server code moves to a pure file (lib/day-types.ts, lib/answer-text.ts) or into the capability's
// *.server.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
// Static imports and re-exports, plus inline type imports (`import("../x").Y`), which reach the same files.
const IMPORT = /^\s*(?:import|export)[^;]*?from\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/gm;

function resolveLocal(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, join(base, "index.ts")]) if (c.endsWith(".ts") && existsSync(c)) return c;
  return null;
}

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
      if (!spec.startsWith(".")) {
        if (spec !== "zod") problems.push(`${chain(f)} imports ${spec}`);
        continue;
      }
      const r = resolveLocal(f, spec);
      if (!r || from.has(r)) continue;
      from.set(r, f);
      if (/^netlify\//.test(relative(ROOT, r)) || r.endsWith(".server.ts")) problems.push(`${chain(r)} is server code`);
      else queue.push(r);
    }
  }
  assert.deepEqual(problems, [], "move the type to a pure file, or into the capability's *.server.ts");
});
