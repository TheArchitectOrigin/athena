// Any source that implements `documents` takes a note, with nothing in the driver or the store knowing its name. A
// made-up provider shaped like OneDrive (a .docx in Athena's app folder; no source folder exists for it) is added beside
// the registry's; a note is sent to it, sent again, and undone, and document_exports records it under its own
// provider id (migration 0103). What it didn't make it never changes.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/documents-any-provider.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Empties document_exports and its connectors first.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DocumentsSource } from "./capabilities/documents.server";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}

test("a made-up documents provider takes a note, updates it, and undoes only what it made", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const { qRaw, createNote, AthenaInputError } = await import("./db");
  const { createConnector, setConnectorStatus } = await import("./connectors");
  const { documentAccounts, sendNote, undoExport, listExports, setDocumentSources } = await import("./documents");

  await qRaw(`DELETE FROM document_exports`);
  await qRaw(`DELETE FROM connectors WHERE provider = 'onedrive'`);

  // The app folder is the drive's own, so nothing is made beside the file; Undo sends it to the recycle bin.
  const files = new Map<string, { name: string; text: string; binned: boolean }>([["someone-elses-file", { name: "Budget.xlsx", text: "", binned: false }]]);
  let n = 0;
  const onedrive: DocumentsSource = {
    async create(_ctx, input) {
      const id = `01ATHENA${String(++n).padStart(4, "0")}`;
      files.set(id, { name: `${input.title}.docx`, text: input.markdown, binned: false });
      return { id, url: `https://onedrive.example.com/edit?id=${id}` };
    },
    async replace(ctx, input) {
      if (!ctx.owned.has(input.id)) throw new AthenaInputError("Athena only changes files it made");
      files.set(input.id, { name: `${input.title}.docx`, text: input.markdown, binned: false });
    },
    async undo(ctx, { id }) {
      if (!ctx.owned.has(id)) throw new AthenaInputError("Athena only changes files it made");
      files.get(id)!.binned = true;
      return {};
    },
  };

  try {
    setDocumentSources({ onedrive });
    const account = await createConnector({ name: "OneDrive", provider: "onedrive", account_label: "personal", url: "https://graph.microsoft.example.com", auth_type: "oauth", secrets: {} });
    await setConnectorStatus(account.id, "connected");
    assert.ok((await documentAccounts()).some((a) => a.id === account.id && a.provider === "onedrive"), "an account to send to");

    const note = await createNote({ title: "Trip plan", body: "# Lisbon\n\n- [ ] Book the train" });
    const sent = await sendNote(note.id, "onedrive");
    assert.equal(sent.updated, false);
    assert.equal(sent.export.provider, "onedrive");
    assert.equal(files.get(sent.export.external_id)?.name, "Trip plan.docx");
    const [row] = await qRaw<{ provider: string; kind: string }>(`SELECT provider, kind FROM document_exports WHERE id = $1`, [sent.export.id]);
    assert.deepEqual(row, { provider: "onedrive", kind: "doc" }, "stored under its own provider id");

    // Sent again: the same file, rewritten.
    const again = await sendNote(note.id, "onedrive");
    assert.equal(again.updated, true);
    assert.equal(again.export.id, sent.export.id);
    assert.equal((await listExports(note.id)).length, 1);

    // Undo: only the file Athena made goes, and only once.
    const undone = await undoExport(sent.export.id);
    assert.ok(undone.undone_at);
    assert.equal(files.get(sent.export.external_id)?.binned, true);
    assert.equal(files.get("someone-elses-file")?.binned, false, "nothing else in the drive is touched");
    await assert.rejects(undoExport("5a3e0000-0000-4000-8000-00000000beef"), /Athena didn't make that/);
  } finally {
    setDocumentSources(null);
    await qRaw(`DELETE FROM connectors WHERE provider = 'onedrive'`);
  }
});
