/**
 * The `work` contract kit: the tests every source that provides `work` runs on its own made-up fixtures
 * (sources/<id>/server.test.ts). Call workContract once from a test file; it registers the tests.
 *
 * It checks, through the source's own me() and read() and a fake account that answers from the fixtures:
 *  - the manifest says what it counts, and the tools the source calls are ones the manifest reads;
 *  - every record fits the contract (workItemProblem), carries the source's storage key and the kind its manifest
 *    counts, and nothing about another person rides along;
 *  - ids are stable: reading the same world twice gives the same ids, so storage replaces rather than adds;
 *  - paging ends, and every page's cursor is new;
 *  - a reply in a shape the source doesn't know fails with ShapeUnknown, and storage never sees it;
 *  - only allowed tools are called: with only `needs` allowed, it never calls an extra.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { RECORD_OF, workInfo, workItemProblem, type WorkItem } from "./work";
import type { WorkReadContext, WorkSource } from "./work.server";
import { storageKeyOf, type SourceManifest } from "../sources/types";
import { ShapeUnknown } from "../../netlify/lib/connectors/work-parse";

export interface WorkFixtures {
  /** The fake account: a tool's reply text for these arguments. Throw for a tool it doesn't know. */
  answer(tool: string, args: Record<string, unknown>): string;
  /** Ids the owner's own work must include, by stream. */
  mine: Record<string, string[]>;
  /** Text that must never reach a record: teammates' names, ids, descriptions. */
  never: string[];
  /** A reply no tool of this source would give in a shape it knows. */
  garbled?: string;
}

const PAGE = 2;

function context(source: WorkSource, fixtures: WorkFixtures, allowed: ReadonlySet<string>, calls: string[], answer = fixtures.answer): Omit<WorkReadContext, "me"> {
  return {
    call: async (tool, args) => {
      calls.push(tool);
      if (!allowed.has(tool)) throw new Error(`${tool} isn't allowed`);
      return answer(tool, args);
    },
    allowed,
    known: async () => new Map<string, WorkItem>(),
    lookups: { left: 1000 },
    over: () => false,
    memo: {},
    key: (id) => `k:${id}`,
  };
}

/** Every page of every stream, from a year back. */
async function readAll(source: WorkSource, ctx: WorkReadContext): Promise<Map<string, WorkItem[]>> {
  const out = new Map<string, WorkItem[]>();
  const since = new Date(Date.now() - 366 * 86_400_000).toISOString();
  for (const stream of source.streams(ctx.allowed)) {
    const items: WorkItem[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    for (let n = 0; ; n++) {
      assert.ok(n < 50, `${stream}: paging never ends`);
      const page = await source.read(ctx, { stream, since, cursor, size: PAGE });
      assert.ok(page.read >= page.items.length, `${stream}: a page keeps no more than it read`);
      items.push(...page.items);
      if (!page.next) break;
      assert.ok(!cursors.has(page.next), `${stream}: the cursor ${page.next} came back twice`);
      cursors.add(page.next);
      cursor = page.next;
    }
    out.set(stream, items);
  }
  return out;
}

export function workContract(manifest: Pick<SourceManifest, "id" | "capabilities" | "connections" | "readTools">, source: WorkSource, fixtures: WorkFixtures): void {
  const key = storageKeyOf(manifest.id);
  const info = workInfo(manifest);
  const all = new Set([...source.needs, ...(source.extra ?? [])]);

  test(`${manifest.id} work: the manifest says what it counts, and reads the tools it calls`, () => {
    assert.ok(info, "capabilities.work.kinds lists issues or code-reviews");
    assert.ok(manifest.connections.some((c) => (c.provides as readonly string[]).includes("work")), "a connection provides work");
    for (const t of all) assert.ok(manifest.readTools.includes(t), `${t} is one of the manifest's readTools`);
    assert.ok(source.streams(all).length, "it reads at least one stream");
    for (const s of source.streams(new Set(source.needs))) assert.ok(source.streams(all).includes(s), `${s}: fewer tools never add a stream`);
  });

  test(`${manifest.id} work: records fit the contract, are the owner's own, and keep their ids`, async () => {
    const calls: string[] = [];
    const ctx = context(source, fixtures, all, calls);
    const me = await source.me(ctx.call);
    assert.ok(me.id, "me() gives an id");
    const first = await readAll(source, { ...ctx, me });
    const kinds = new Set(info!.kinds.map((k) => RECORD_OF[k]));
    for (const [stream, items] of first) {
      for (const i of items) {
        assert.equal(workItemProblem(i, key), null, `${stream}: ${workItemProblem(i, key)}`);
        assert.ok(kinds.has(i.kind), `${stream}: a ${i.kind} from a source that counts ${info!.kinds.join(", ")}`);
      }
      const ids = items.map((i) => i.id);
      assert.equal(new Set(ids).size, ids.length, `${stream}: an id came back twice`);
      for (const id of fixtures.mine[stream] ?? []) assert.ok(ids.includes(id), `${stream}: ${id} is the owner's and should be read`);
    }
    for (const stream of Object.keys(fixtures.mine)) assert.ok(first.has(stream), `${stream} is read`);
    const text = JSON.stringify([...first.values()]);
    for (const w of fixtures.never) assert.ok(!text.includes(w), `${JSON.stringify(w)} reached a record`);
    // The same world again: the same ids, so storage replaces rather than adds.
    const again = await readAll(source, { ...context(source, fixtures, all, []), me });
    for (const [stream, items] of first) assert.deepEqual((again.get(stream) ?? []).map((i) => i.id).sort(), items.map((i) => i.id).sort(), `${stream}: ids are stable`);
  });

  test(`${manifest.id} work: only allowed tools are called`, async () => {
    const calls: string[] = [];
    const needs = new Set(source.needs);
    const ctx = context(source, fixtures, needs, calls);
    const me = await source.me(ctx.call);
    await readAll(source, { ...ctx, me });
    for (const t of calls) assert.ok(needs.has(t), `called ${t} with only ${source.needs.join(", ")} allowed`);
  });

  test(`${manifest.id} work: a reply in an unknown shape fails with ShapeUnknown`, async () => {
    for (const bad of ["Here are your issues: none", JSON.stringify({ unexpected: true }), ...(fixtures.garbled ? [fixtures.garbled] : [])]) {
      const ctx = context(source, fixtures, all, [], () => bad);
      await assert.rejects(source.me(ctx.call), ShapeUnknown, `me() takes ${bad.slice(0, 40)}`);
      const real = context(source, fixtures, all, []);
      const me = await source.me(real.call);
      for (const stream of source.streams(all)) {
        await assert.rejects(source.read({ ...ctx, me }, { stream, since: new Date(0).toISOString(), size: PAGE }), ShapeUnknown, `${stream} takes ${bad.slice(0, 40)}`);
      }
    }
  });
}
