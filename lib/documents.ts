/**
 * Sending a note out, to any source that provides `documents` (lib/capabilities/documents.ts): today a new Google Doc
 * in an "Athena" folder, or a new Notion page under the parent the owner picked. Every doc and page made is kept in
 * document_exports (migrations 0047 and 0103), and that list is the only thing Athena may change later: send the
 * note again to update it, or Undo to take it away where the owner can still get it back.
 *
 * The providers are reached through their sources (sources/<id>/server.ts), loaded on first use, so lib/ stays free of
 * the connector clients: netlify/lib/connectors/documents-port.ts lists them and their transports, and each checks
 * every request against documents-rules.ts. Tests pass their own transports, or their own source.
 */
import { isVia, provenanceValues, type Provenance } from "./provenance";
import { calloutsAsQuotes } from "./callouts";
import { AthenaInputError, getNote, q, sealer } from "./db";
import { isEncryptedPlaceholder } from "./encrypted";
import { listConnectors } from "./connectors";
import { documentsName, documentsProvider, documentsProviders } from "./capabilities/documents";
import type { DocumentsContext, DocumentsIo, DocumentsSource, MadeFolder } from "./capabilities/documents.server";

export { isDocumentProvider } from "./capabilities/documents";

/** A provider id whose manifest provides `documents`. */
export type DocumentProvider = string;

export interface DocumentExport {
  id: string;
  note_id: string | null;
  provider: DocumentProvider;
  connector_id: string;
  external_id: string;
  url: string;
  title: string;
  created_at: string;
  updated_at: string;
  undone_at: string | null;
}

// ---------- The sources, and how they're reached ----------

let io: Partial<DocumentsIo> = {};
let extra: Record<string, DocumentsSource> = {};
let loaded: Promise<{ sources: Map<string, DocumentsSource>; io: (deps: Partial<DocumentsIo>) => DocumentsIo }> | null = null;

/** Tests: fake transports in place of the real fetch and MCP opener (every gate still runs). Null puts them back. */
export function setDocumentsIo(deps: Partial<DocumentsIo> | null): void {
  io = deps ?? {};
}
/** Tests: a source of their own beside the registry's, by provider id. Null takes them away. */
export function setDocumentSources(sources: Record<string, DocumentsSource> | null): void {
  extra = sources ?? {};
}

async function wiring(): Promise<{ source(provider: string): DocumentsSource; io: DocumentsIo }> {
  loaded ??= import("../netlify/lib/connectors/documents-port").then((m) => ({ sources: m.documentSources(), io: m.documentsIo }));
  const w = await loaded;
  return {
    source(provider) {
      const s = extra[provider] ?? w.sources.get(provider);
      if (!s) throw new AthenaInputError(`Athena can't send notes to ${documentsName(provider)}`);
      return s;
    },
    io: w.io(io),
  };
}

const COLS = `id, note_id, provider, connector_id, external_id, url, title, created_at, updated_at, undone_at`;

/** Where a note can go: connected accounts of every documents provider; one that needs a parent only once it has one. */
export interface DocumentAccount {
  id: string;
  provider: DocumentProvider;
  name: string;
  label: string;
  /** needsParent: the page new ones go under. */
  parent_title?: string;
}

/** The parent each account has picked, if any ("Let Athena create pages"). */
async function parents(): Promise<Map<string, { provider: string; id: string | null; title: string }>> {
  const rows = await q<{ id: string; provider: string; write_parent_id: string | null; write_parent_title: string }>(`SELECT id, provider, write_parent_id, write_parent_title FROM connectors`);
  return new Map(rows.map((r) => [r.id, { provider: r.provider, id: r.write_parent_id, title: r.write_parent_title }]));
}

export async function documentAccounts(): Promise<DocumentAccount[]> {
  const all = await listConnectors();
  const picked = await parents();
  const out: DocumentAccount[] = [];
  for (const c of all) {
    if (c.status !== "connected" && c.status !== "pending") continue;
    const p = documentsProvider(c.provider) ?? (extra[c.provider] ? { needsParent: false } : undefined);
    if (!p) continue;
    if (!p.needsParent) {
      // Set to Off on its account page (lib/write-policy.ts): not somewhere a note can go.
      if (c.write_policy?.documents !== "off") out.push({ id: c.id, provider: c.provider, name: c.name, label: c.account_label });
      continue;
    }
    const parent = picked.get(c.id);
    if (parent?.id) out.push({ id: c.id, provider: c.provider, name: c.name, label: c.account_label, parent_title: parent.title });
  }
  return out;
}

/** A needsParent account: whether Athena may create pages, and under which page. */
export async function parentState(connectorId: string): Promise<{ enabled: boolean; parent: { id: string; title: string } | null }> {
  const p = (await parents()).get(connectorId);
  if (!p || !documentsProvider(p.provider)?.needsParent) throw new AthenaInputError("That account doesn't let you pick a page for new ones");
  return p.id ? { enabled: true, parent: { id: p.id, title: p.title } } : { enabled: false, parent: null };
}

/** Turn "Let Athena create pages" on (with the parent page picked) or off (null). */
export async function setParent(connectorId: string, parent: { id: string; title: string } | null): Promise<{ enabled: boolean; parent: { id: string; title: string } | null }> {
  const p = (await parents()).get(connectorId);
  const provider = p ? documentsProvider(p.provider) : undefined;
  if (!p || !provider?.needsParent) throw new AthenaInputError("That account doesn't let you pick a page for new ones");
  const source = (await wiring()).source(p.provider);
  const id = parent ? (source.parentId?.(parent.id) ?? null) : null;
  if (parent && !id) throw new AthenaInputError(`That isn't a ${provider.label} page`);
  const title = parent ? parent.title.trim().slice(0, 200) || "Untitled" : "";
  const s = await sealer();
  const rows = await q<{ id: string }>(`UPDATE connectors SET write_parent_id = $2, write_parent_title = $3, updated_at = now() WHERE id = $1 AND provider = $4 RETURNING id`, [connectorId, id, s.text(title), p.provider]);
  if (!rows.length) throw new AthenaInputError("That account doesn't let you pick a page for new ones");
  return id ? { enabled: true, parent: { id, title } } : { enabled: false, parent: null };
}

/** Pages a needsParent account can see, for the parent picker. */
export async function searchParents(connectorId: string, query: string): Promise<Array<{ id: string; title: string; url: string }>> {
  const p = (await parents()).get(connectorId);
  if (!p || !documentsProvider(p.provider)?.needsParent) throw new AthenaInputError("That account doesn't let you pick a page for new ones");
  const w = await wiring();
  const source = w.source(p.provider);
  if (!source.parents) throw new AthenaInputError(`${documentsName(p.provider)} can't list pages`);
  return source.parents({ connectorId, io: w.io }, query);
}

export async function listExports(noteId: string): Promise<DocumentExport[]> {
  return q<DocumentExport>(`SELECT ${COLS} FROM document_exports WHERE note_id = $1 AND kind <> 'folder' ORDER BY created_at DESC`, [noteId]);
}

/** Every external id Athena made in this account: the only ones it may change. */
export async function ownedIds(connectorId: string): Promise<Set<string>> {
  const rows = await q<{ external_id: string }>(`SELECT external_id FROM document_exports WHERE connector_id = $1`, [connectorId]);
  return new Set(rows.map((r) => r.external_id));
}

async function pickAccount(to: DocumentProvider, connectorId?: string): Promise<DocumentAccount> {
  const accounts = (await documentAccounts()).filter((a) => a.provider === to);
  const account = connectorId ? accounts.find((a) => a.id === connectorId) : accounts[0];
  if (!account) throw new AthenaInputError(await noAccountWhy(to, connectorId));
  return account;
}

/** Why there's nowhere to send a note: the account is set to Off, or there isn't one ready. */
export async function noAccountWhy(to: DocumentProvider, connectorId?: string): Promise<string> {
  const off = (await listConnectors()).find((c) => c.provider === to && c.status === "connected" && c.write_policy?.documents === "off" && (!connectorId || c.id === connectorId));
  if (off) return `“Let Athena create ${documentsProvider(to)?.noun ?? "doc"}s” is Off for ${off.name}. Set it to Ask me first or Allow in Sources.`;
  return documentsProvider(to)?.setup ?? `Add a ${documentsName(to)} account in Sources first`;
}

/** What a source works with for one account: what Athena made there, its folder, and the parent the owner picked. */
async function contextFor(account: { id: string; provider: string }, w: { io: DocumentsIo }): Promise<DocumentsContext> {
  const [folder] = await q<{ external_id: string }>(`SELECT external_id FROM document_exports WHERE connector_id = $1 AND kind = 'folder' AND undone_at IS NULL ORDER BY created_at DESC LIMIT 1`, [account.id]);
  const parent = documentsProvider(account.provider)?.needsParent ? ((await parents()).get(account.id)?.id ?? null) : null;
  return { connectorId: account.id, owned: await ownedIds(account.id), folder: folder?.external_id ?? null, parent, io: w.io };
}

/** Record a folder a source made, so it's Athena's from now on. */
async function keepFolder(account: { id: string; provider: string }, f: MadeFolder, provenance?: Provenance | null): Promise<void> {
  const s = await sealer();
  await q(
    `INSERT INTO document_exports (provider, connector_id, kind, external_id, url, title, source_id, via) VALUES ($1, $2, 'folder', $3, $4, $5, $6, $7)
     ON CONFLICT (connector_id, external_id) DO NOTHING`,
    [account.provider, account.id, f.id, f.url ?? "", s.text(f.title), ...exportProvenance(provenance)],
  );
}

/** An export's source_id and via. Its connector_id is always the account it went to, never the provenance's. */
function exportProvenance(provenance: Provenance | null | undefined): [string | null, string | null] {
  const [sourceId, , via] = provenanceValues(provenance);
  return [sourceId, via];
}

/** athena:// links mean nothing outside Athena: their labels stay, the links go. Callouts become quotes (lib/callouts.ts). */
export function outsideMarkdown(md: string): string {
  return calloutsAsQuotes(md).replace(/\[@?((?:\\.|[^\]\\\n])*)\]\(athena:\/\/[a-z]+\/[0-9a-f-]{36}(?:\s+"[^"]*")?\)/gi, (_m, label: string) => label.replace(/\\(.)/g, "$1"));
}

export interface SendResult {
  export: DocumentExport;
  /** The note had been sent to this account before: that doc or page was updated instead of making another. */
  updated: boolean;
  account: DocumentAccount;
}

/** Send a note: a new doc or page, or an update of the one made from it last time (unless that was undone). */
export async function sendNote(
  noteId: string,
  to: DocumentProvider,
  /** provenance: how the send was asked for (lib/provenance.ts); written on the rows it adds. */
  opts: { connectorId?: string; provenance?: Provenance | null } = {},
): Promise<SendResult> {
  const note = await getNote(noteId);
  if (!note) throw new AthenaInputError("No such note");
  if (isEncryptedPlaceholder(note.title) || isEncryptedPlaceholder(note.body)) throw new AthenaInputError("That note can't be read right now, so it can't be sent");
  const account = await pickAccount(to, opts.connectorId);
  const w = await wiring();
  const source = w.source(to);
  const title = note.title.trim() || "Untitled";
  const markdown = outsideMarkdown(note.body);
  const s = await sealer();
  const [previous] = await q<DocumentExport>(
    `SELECT ${COLS} FROM document_exports WHERE note_id = $1 AND connector_id = $2 AND kind <> 'folder' AND undone_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [noteId, account.id],
  );
  const ctx = await contextFor(account, w);

  if (previous) {
    await source.replace(ctx, { id: previous.external_id, title, markdown });
    const [row] = await q<DocumentExport>(`UPDATE document_exports SET title = $2, updated_at = now() WHERE id = $1 RETURNING ${COLS}`, [previous.id, s.text(title)]);
    return { export: row, updated: true, account };
  }

  const made = await source.create(ctx, { title, markdown });
  if (made.folder) await keepFolder(account, made.folder, opts.provenance);
  const kind = documentsProvider(to)?.noun ?? "doc";
  const [row] = await q<DocumentExport>(
    `INSERT INTO document_exports (note_id, provider, connector_id, kind, external_id, url, title, source_id, via) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (connector_id, external_id) DO UPDATE SET note_id = EXCLUDED.note_id, url = EXCLUDED.url, title = EXCLUDED.title, undone_at = NULL, updated_at = now(),
       source_id = COALESCE(document_exports.source_id, EXCLUDED.source_id), via = COALESCE(document_exports.via, EXCLUDED.via)
     RETURNING ${COLS}`,
    [noteId, to, account.id, kind, made.id, made.url, s.text(title), ...exportProvenance(opts.provenance)],
  );
  return { export: row, updated: false, account };
}

/**
 * Undo a send: the source takes the doc or page away where the owner can still get it back (Drive's trash, Notion's
 * "Removed by Athena" page beside it). Only for a row in document_exports, so only for something Athena made.
 */
export async function undoExport(id: string): Promise<DocumentExport> {
  const [found] = await q<DocumentExport & { source_id: string | null; via: string | null }>(`SELECT ${COLS}, source_id, via FROM document_exports WHERE id = $1 AND kind <> 'folder'`, [id]);
  if (!found) throw new AthenaInputError("Athena didn't make that");
  const { source_id, via, ...row } = found;
  if (row.undone_at) return row;
  const w = await wiring();
  const account = { id: row.connector_id, provider: row.provider };
  const r = await w.source(row.provider).undo(await contextFor(account, w), { id: row.external_id });
  // The folder an undo makes comes from the send it undoes.
  if (r.folder) await keepFolder(account, r.folder, isVia(via) ? { source_id, via } : null);
  const [done] = await q<DocumentExport>(`UPDATE document_exports SET undone_at = now(), updated_at = now() WHERE id = $1 RETURNING ${COLS}`, [id]);
  return done;
}

/** Every provider a note can go to, for the assistant's tool and the routes. */
export const documentProviderIds = (): string[] => documentsProviders().map((p) => p.id);

/** "Google Docs", "Notion": for receipts. */
export { documentsName };
