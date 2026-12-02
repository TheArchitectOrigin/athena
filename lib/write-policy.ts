/**
 * The owner's Off, Ask me first or Allow for each write an account has, stored in connectors.write_policy
 * (lib/capabilities/writes.ts says what each means). Ask, flows and assistants read it here to decide whether a
 * write waits for a card or happens straight away; callTool reads it from the connector it already holds.
 *
 * Setting a value never turns a switch on or off: the account page does that through the same routes as before
 * (the scope, Athena's markers, the parent page), which ask for the provider's permission when the setting
 * leaves Off. So the stored value can only narrow what the switch allows.
 */
import { AthenaInputError, q } from "./db";
import { documentsProvider } from "./capabilities/documents";
import { callToolPolicy, isWriteCapability, isWritePolicy, policyOf, providesWrite, type WriteCapabilityId, type WritePolicies, type WritePolicy } from "./capabilities/writes";

interface Row {
  id: string;
  provider: string;
  scope: string;
  status: string;
  auth_type: string;
  oauth: { google_route?: string } | null;
  write_policy: WritePolicies | null;
  write_parent_id: string | null;
}

async function row(connectorId: string): Promise<Row | null> {
  const [r] = await q<Row>(`SELECT id, provider, scope, status, auth_type, oauth, write_policy, write_parent_id FROM connectors WHERE id = $1`, [connectorId]);
  return r ?? null;
}

function inForce(r: Row, cap: WriteCapabilityId): WritePolicy {
  if (r.status !== "connected") return "off";
  if (cap !== "documents") return callToolPolicy(r, cap);
  // Documents: a source that needs a parent page is on once one is picked; one that doesn't is on while connected.
  const on = documentsProvider(r.provider)?.needsParent ? !!r.write_parent_id : true;
  return policyOf(on, r.write_policy, cap);
}

/** The setting in force for one account and write. Off for an account that isn't there or isn't connected. */
export async function writePolicy(connectorId: string | null | undefined, cap: WriteCapabilityId): Promise<WritePolicy> {
  const r = connectorId ? await row(connectorId) : null;
  return r ? inForce(r, cap) : "off";
}

/** Does this write skip the card? Only Allow, on a connected account. */
export async function allowsWithoutCard(connectorId: string | null | undefined, cap: WriteCapabilityId): Promise<boolean> {
  return (await writePolicy(connectorId, cap)) === "allow";
}

/**
 * Does a draft written now go straight to Drafts, whichever account it lands in? Every connected account with drafts
 * on is set to Allow, and there's at least one. A flow's draft step reads this before it writes: the account is picked
 * only as the draft is written (the thread's own first), so one set to Ask me first means the step waits for Go.
 */
export async function draftsAllowed(): Promise<boolean> {
  const rows = await q<Row>(`SELECT id, provider, scope, status, auth_type, oauth, write_policy, write_parent_id FROM connectors WHERE status = 'connected'`);
  const on = rows.filter((r) => providesWrite(r, "mail.drafts")).map((r) => inForce(r, "mail.drafts")).filter((p) => p !== "off");
  return on.length > 0 && on.every((p) => p === "allow");
}

/** Save the owner's choice for one write (PUT /api/connectors/:id/write-policy). Returns every stored choice. */
export async function setWritePolicy(connectorId: string, cap: unknown, policy: unknown): Promise<WritePolicies> {
  if (!isWriteCapability(cap)) throw new AthenaInputError("capability: mail.drafts, calendar.rsvp, calendar.write or documents");
  if (!isWritePolicy(policy)) throw new AthenaInputError("policy: off, ask or allow");
  const r = await row(connectorId);
  if (!r) throw new AthenaInputError("Account not found", 404);
  if (!providesWrite(r, cap)) throw new AthenaInputError("That account can't make that kind of change");
  const [out] = await q<{ write_policy: WritePolicies }>(
    `UPDATE connectors SET write_policy = write_policy || jsonb_build_object($2::text, $3::text), updated_at = now() WHERE id = $1 RETURNING write_policy`,
    [connectorId, cap, policy],
  );
  return out.write_policy;
}
