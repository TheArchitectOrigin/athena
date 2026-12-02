/**
 * The `documents` contract kit: the tests every source that provides `documents` runs on its own made-up service
 * (sources/<id>/server.test.ts). Call documentsContract once from a test file; it registers the tests.
 *
 * Through the source's own create, replace and undo, against a fake service the fixtures build fresh for each test:
 *  - the manifest's words are all there, and a source that needs a parent can list and read parents;
 *  - create makes one with an id and an https link; a folder it made comes back to be recorded;
 *  - replace and undo work on what it made;
 *  - refusal: replace or undo of an id Athena didn't make is refused before anything reaches the service, and so is a
 *    create with no parent when one is needed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { documentsInfoProblem, type DocumentsInfo } from "./documents";
import type { DocumentsContext, DocumentsIo, DocumentsSource } from "./documents.server";
import type { SourceManifest } from "../sources/types";

export interface DocumentsWorld {
  io: DocumentsIo;
  connectorId: string;
  /** Every request or tool call that reached the fake service. */
  calls(): number;
}

export interface DocumentsFixtures {
  /** A fresh fake service, with one signed-in account. */
  world(): DocumentsWorld;
  /** needsParent: a parent page id the fake service knows. */
  parent?: string;
  /** An id the fake service would accept, which Athena didn't make. */
  stranger: string;
}

export function documentsContract(manifest: Pick<SourceManifest, "id" | "capabilities" | "connections">, source: DocumentsSource, fixtures: DocumentsFixtures): void {
  const info = manifest.capabilities.documents as DocumentsInfo | undefined;
  const ctx = (w: DocumentsWorld, o: Partial<DocumentsContext> = {}): DocumentsContext => ({ connectorId: w.connectorId, owned: new Set(), folder: null, parent: info?.needsParent ? (fixtures.parent ?? null) : null, io: w.io, ...o });

  test(`${manifest.id} documents: the manifest words it, and a parent is only asked for when it's needed`, () => {
    assert.equal(documentsInfoProblem(info), null, documentsInfoProblem(info) ?? "");
    assert.ok(manifest.connections.some((c) => (c.provides as readonly string[]).includes("documents")), "a connection provides documents");
    assert.equal(!!source.parents, !!info?.needsParent, "parents() exactly when needsParent");
    assert.equal(!!source.parentId, !!info?.needsParent, "parentId() exactly when needsParent");
    if (info?.needsParent) {
      assert.ok(fixtures.parent, "fixtures give a parent");
      assert.equal(source.parentId!(fixtures.parent!), fixtures.parent, "a parent's own id reads as itself");
      assert.equal(source.parentId!("not an id"), null);
    }
  });

  test(`${manifest.id} documents: create, send again, undo`, async () => {
    const w = world();
    const c = ctx(w);
    const made = await source.create(c, { title: "Trip plan", markdown: "# Lisbon\n\n- [ ] Book the train\n- **Pack** light" });
    assert.ok(made.id, "an id");
    assert.match(made.url, /^https:\/\//, "an https link");
    c.owned.add(made.id);
    if (made.folder) {
      assert.ok(made.folder.id && made.folder.title, "a folder it made has an id and a title");
      c.owned.add(made.folder.id);
      c.folder = made.folder.id;
    }
    await source.replace(c, { id: made.id, title: "Trip plan, again", markdown: "# Lisbon\n\nChanged." });
    const undone = await source.undo(c, { id: made.id });
    if (undone.folder) assert.ok(undone.folder.id && undone.folder.title, "a folder undo made has an id and a title");
    if (info?.needsParent) {
      const found = await source.parents!({ connectorId: w.connectorId, io: w.io }, "");
      assert.ok(Array.isArray(found));
      for (const p of found) assert.ok(p.id && p.title && /^https:\/\//.test(p.url), "a parent has an id, a title and a link");
    }
  });

  test(`${manifest.id} documents: what Athena didn't make is refused before it reaches the service`, async () => {
    const w = world();
    const made = await source.create(ctx(w), { title: "Mine", markdown: "Mine." });
    const before = w.calls();
    const c = ctx(w, { owned: new Set([made.id]) });
    await assert.rejects(source.replace(c, { id: fixtures.stranger, title: "Theirs", markdown: "Overwritten" }), "replace of an id Athena didn't make");
    await assert.rejects(source.undo(c, { id: fixtures.stranger }), "undo of an id Athena didn't make");
    assert.equal(w.calls(), before, "nothing reached the service");
    if (info?.needsParent) {
      await assert.rejects(source.create(ctx(w, { parent: null }), { title: "Nowhere", markdown: "" }), "a create with no parent");
      assert.equal(w.calls(), before, "nothing reached the service");
    }
  });

  function world(): DocumentsWorld {
    return fixtures.world();
  }
}
