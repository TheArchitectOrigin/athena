// Every (source, connection, write tool) pair Athena has, as a snapshot: a change that adds a write shows here.
// Direct connections list what their adapter offers with every switch on; an MCP connection lists the map's tools
// for the write capabilities it opts in to (Athena's own code calls them, or refuses them: mcp-client.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { directFor } from "../../netlify/lib/connectors/direct";
import { draftScopeOf } from "./mail";
import { calendarWriteScope, MOVE_MARKER, rsvpScopeOf } from "./calendar";
import { WRITE_CAPABILITIES, writeCapabilityOf, type WriteCapabilityId } from "./writes";

function writePairs(): string[] {
  const out: string[] = [];
  for (const m of SOURCE_MANIFESTS)
    for (const conn of m.connections) {
      // Every switch on: each permission and marker the manifest names.
      const scope = [m.scope, draftScopeOf(m.id), rsvpScopeOf(m.id), calendarWriteScope(m.id), MOVE_MARKER].filter(Boolean).join(" ");
      const account = { provider: m.id, auth_type: conn.auth, oauth: conn.oauthRoute ? { google_route: conn.oauthRoute } : {}, scope };
      const adapter = conn.via === "direct" ? directFor(account as never) : undefined;
      if (adapter) {
        for (const t of adapter.tools(account as never)) if (!t.annotations.readOnlyHint) out.push(`${m.id} ${conn.id} ${t.name}`);
      }
      for (const cap of conn.provides) {
        const w = WRITE_CAPABILITIES[cap as WriteCapabilityId];
        if (!w) continue;
        if (!adapter && !w.directOnly) for (const t of w.tools) out.push(`${m.id} ${conn.id} ${t} (${w.viaCallTool ? "server" : "documents port"})`);
        if (adapter && !w.viaCallTool) out.push(`${m.id} ${conn.id} ${cap} (documents port)`);
      }
    }
  return out;
}

test("the write tools: every (source, connection, tool) pair", () => {
  assert.deepEqual(writePairs(), [
    "fastmail token create_draft",
    "gmail oauth create_draft",
    "gmail mcp create_draft (server)",
    "google-calendar oauth respond_to_event",
    "google-calendar oauth move_event",
    "google-calendar oauth create_event",
    "google-calendar oauth undo_create_event",
    "google-docs oauth documents (documents port)",
    "icloud-calendar token respond_to_event",
    "icloud-calendar token move_event",
    "icloud-calendar token create_event",
    "icloud-calendar token undo_create_event",
    "notion oauth notion-create-pages (documents port)",
    "notion oauth notion-update-page (documents port)",
    "notion oauth notion-move-pages (documents port)",
    "outlook-calendar oauth respond_to_event",
    "outlook-calendar oauth move_event",
    "outlook-calendar oauth create_event",
    "outlook-calendar oauth undo_create_event",
    "outlook-mail oauth create_draft",
  ]);
});

test("every write tool an adapter offers is in the closed map, under a capability its connection opts in to", () => {
  for (const m of SOURCE_MANIFESTS)
    for (const conn of m.connections) {
      if (conn.via !== "direct") continue;
      const scope = [m.scope, draftScopeOf(m.id), rsvpScopeOf(m.id), calendarWriteScope(m.id), MOVE_MARKER].filter(Boolean).join(" ");
      const account = { provider: m.id, auth_type: conn.auth, oauth: conn.oauthRoute ? { google_route: conn.oauthRoute } : {}, scope };
      for (const t of directFor(account as never)?.tools(account as never) ?? []) {
        if (t.annotations.readOnlyHint) continue;
        const cap = writeCapabilityOf(t.name);
        assert.ok(cap, `${m.id}: ${t.name} writes but isn't in lib/capabilities/writes.ts`);
        assert.ok((conn.provides as string[]).includes(cap!), `${m.id}: ${t.name} is ${cap}, which ${conn.id} doesn't provide`);
      }
    }
});

test("a switch off, or the wrong route, is refused in the words the account page uses", () => {
  const off = { provider: "google-calendar", scope: "", name: "Work calendar" };
  assert.equal(WRITE_CAPABILITIES["calendar.rsvp"].on!(off), false);
  assert.equal(WRITE_CAPABILITIES["calendar.write"].off!(off), "“Let Athena add and update events” isn't on for Work calendar");
  assert.equal(WRITE_CAPABILITIES["calendar.rsvp"].viaServer!(off), "Athena can't answer invites through Work calendar's server");
  assert.equal(WRITE_CAPABILITIES["mail.drafts"].off!({ ...off, provider: "gmail" }), "Drafts aren't turned on for Work calendar");
  assert.equal(writeCapabilityOf("send_message"), undefined);
});
