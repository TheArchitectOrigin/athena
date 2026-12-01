// Google Docs: its adapter (netlify/lib/connectors/google-docs.ts) for sign-in and status, and `documents`: a new doc
// in the Athena folder of the owner's Drive, rewritten when the note is sent again, moved to Drive's trash on Undo.
// Every request passes googleDocsRequestProblem (lib/documents-rules.ts) first, which refuses any file Athena didn't
// make; the token is drive.file only, so Google shows Athena nothing else anyway.
import type { DocumentsSource } from "../../lib/capabilities/documents.server";
import { ATHENA_FOLDER } from "../../lib/documents-rules";
import { defineServer } from "../../netlify/lib/sources";
import { createDoc, googleDocsAdapter, openDocsAccount, replaceDoc, trashDoc } from "../../netlify/lib/connectors/google-docs";
import manifest from "./manifest";

export const googleDocsDocuments: DocumentsSource = {
  async create(ctx, input) {
    const r = await createDoc(await openDocsAccount(ctx.connectorId, ctx.io.fetch, ctx.io.account), { ...input, folderId: ctx.folder, owned: ctx.owned });
    return { id: r.id, url: r.url, ...(r.folderMade ? { folder: { id: r.folderId, title: ATHENA_FOLDER } } : {}) };
  },
  async replace(ctx, input) {
    await replaceDoc(await openDocsAccount(ctx.connectorId, ctx.io.fetch, ctx.io.account), { ...input, owned: ctx.owned });
  },
  async undo(ctx, { id }) {
    await trashDoc(await openDocsAccount(ctx.connectorId, ctx.io.fetch, ctx.io.account), { id, trashed: true, owned: ctx.owned });
    return {};
  },
};

export default defineServer(manifest, { adapter: googleDocsAdapter, capabilities: { documents: googleDocsDocuments } });
