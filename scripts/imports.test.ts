import { test } from "node:test";
import assert from "node:assert/strict";
import { join, relative } from "node:path";
import { climbsIn, codeFiles, hashFor, IMPORT_MAP, moduleSpecifiers, resolveHash, rewrite, ROOT } from "./imports";

test("no import climbs two or more folders: use the # form from package.json", () => {
  const found = codeFiles().flatMap((f) => climbsIn(f));
  assert.deepEqual(
    found.map((c) => `${relative(ROOT, c.file)}:${c.line} imports ${c.spec}: ${c.hash ? `use "${c.hash}"` : 'add an entry to package.json "imports"'}`),
    [],
    "`npm run imports:fix` rewrites them",
  );
});

test("every # entry names a folder that's there, and resolves the way Node, TypeScript, Vite and esbuild do", () => {
  for (const [key, target] of Object.entries(IMPORT_MAP)) {
    assert.match(key, /^#[a-z]+\/\*(\.[a-z]+)?$/, key);
    assert.match(target, /^\.\/[a-z/]+\/\*\.[a-z]+$/, `${key}: a ./folder/*.ext target, so no tool has to guess the extension`);
  }
  assert.equal(resolveHash("#lib/dates"), join(ROOT, "lib/dates.ts"));
  assert.equal(resolveHash("#lib/llm/index"), join(ROOT, "lib/llm/index.ts"));
  assert.equal(resolveHash("#app/lib/format"), join(ROOT, "app/src/lib/format.ts"));
  assert.equal(resolveHash("#app/styles/places.css"), join(ROOT, "app/src/styles/places.css"));
  assert.equal(resolveHash("#lib/not-a-file"), null);
  assert.equal(resolveHash("#nowhere/x"), null);
  for (const f of ["lib/dates.ts", "lib/llm/index.ts", "app/src/lib/format.ts", "app/src/styles/places.css", "netlify/functions/api.ts", "sources/index.ts"]) {
    assert.equal(resolveHash(hashFor(join(ROOT, f))!), join(ROOT, f), f);
  }
  assert.equal(hashFor(join(ROOT, "lib/dates.ts")), "#lib/dates");
});

test("the codemod rewrites every kind of import that climbs, and leaves the rest", () => {
  const file = join(ROOT, "sources/example/server.ts");
  const before = [
    'import { a } from "../../lib/dates";',
    'import type { B } from "../../netlify/lib/sources";',
    'export { c } from "../../lib/region";',
    'import "../../app/src/styles/places.css";',
    'type D = import("../../lib/dates").X;',
    'const e = await import("../../lib/llm");',
    'declare module "../../netlify/lib/sources" {}',
    'import { f } from "../_shared/x";',
    'import { g } from "./h";',
    'import { z } from "zod";',
    'const s = "../../lib/dates";',
  ].join("\n");
  const after = rewrite(file, before);
  assert.equal(
    after,
    [
      'import { a } from "#lib/dates";',
      'import type { B } from "#netlify/lib/sources";',
      'export { c } from "#lib/region";',
      'import "#app/styles/places.css";',
      'type D = import("#lib/dates").X;',
      'const e = await import("#lib/llm/index");',
      'declare module "#netlify/lib/sources" {}',
      'import { f } from "../_shared/x";',
      'import { g } from "./h";',
      'import { z } from "zod";',
      'const s = "../../lib/dates";',
    ].join("\n"),
  );
  assert.equal(rewrite(file, after), after, "safe to run again");
  assert.equal(moduleSpecifiers(file, before).length, 10, "a plain string isn't an import");
});
