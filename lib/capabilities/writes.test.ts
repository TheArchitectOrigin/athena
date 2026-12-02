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

// ---------- Off, Ask me first, Allow ----------

test("the setting in force: the switch is Off; past it, Allow only when picked, Ask me first otherwise", async () => {
  const { policyOf, callToolPolicy, isWritePolicy, isWriteCapability } = await import("./writes");
  assert.equal(policyOf(false, { "mail.drafts": "allow" }, "mail.drafts"), "off", "no permission: Off, whatever is stored");
  assert.equal(policyOf(true, {}, "mail.drafts"), "ask", "a switch already on, nothing stored: Ask me first");
  assert.equal(policyOf(true, null, "calendar.rsvp"), "ask");
  assert.equal(policyOf(true, { "calendar.rsvp": "allow" }, "calendar.rsvp"), "allow");
  assert.equal(policyOf(true, { "calendar.rsvp": "allow" }, "calendar.write"), "ask", "one write's Allow isn't another's");
  assert.equal(policyOf(true, { documents: "off" }, "documents"), "off", "Off stored narrows a switch left on");
  const gmail = { provider: "gmail", scope: `https://www.googleapis.com/auth/gmail.readonly ${draftScopeOf("gmail")}` };
  assert.equal(callToolPolicy(gmail, "mail.drafts"), "ask");
  assert.equal(callToolPolicy({ ...gmail, write_policy: { "mail.drafts": "allow" } }, "mail.drafts"), "allow");
  assert.equal(callToolPolicy({ ...gmail, scope: "https://www.googleapis.com/auth/gmail.readonly", write_policy: { "mail.drafts": "allow" } }, "mail.drafts"), "off");
  assert.ok(isWritePolicy("allow") && !isWritePolicy("always") && !isWritePolicy(undefined));
  assert.ok(isWriteCapability("documents") && !isWriteCapability("mail.send") && !isWriteCapability("toString"));
  for (const id of Object.keys(WRITE_CAPABILITIES) as WriteCapabilityId[]) assert.match(WRITE_CAPABILITIES[id].allowMeans, /^Allow /, `${id} says what Allow does`);
});

test("callTool refuses Notion's page-writing tools outright, on any route, and a write set to Off", async () => {
  const { callTool } = await import("../../netlify/lib/connectors/mcp-client");
  const { DOCUMENTS_WRITE_TOOLS } = await import("./documents");
  const notion = { id: "00000000-0000-4000-8000-0000000000aa", name: "Notion", provider: "notion", scope: "", auth_type: "oauth", oauth: {} };
  let reached = 0;
  const mcp = { connector: notion, client: { callTool: async () => (reached++, { content: [] }) }, close: async () => undefined } as never;
  const direct = { connector: notion, direct: { tools: [], call: async () => (reached++, { text: "", isError: false }) }, close: async () => undefined } as never;
  assert.equal(DOCUMENTS_WRITE_TOOLS.length, 3);
  for (const tool of DOCUMENTS_WRITE_TOOLS) {
    await assert.rejects(callTool(mcp, tool, { pages: [] }), /makes pages only when you send a note/);
    await assert.rejects(callTool(direct, tool, {}), /makes pages only when you send a note/);
  }
  // Drafts on (the switch), the owner's Off stored: refused before the adapter is reached.
  const gmail = { id: "00000000-0000-4000-8000-0000000000bb", name: "Gmail", provider: "gmail", auth_type: "oauth", oauth: {}, scope: `https://www.googleapis.com/auth/gmail.readonly ${draftScopeOf("gmail")}`, write_policy: { "mail.drafts": "off" } };
  const off = { connector: gmail, direct: { tools: [], call: async () => (reached++, { text: "", isError: false }) }, close: async () => undefined } as never;
  await assert.rejects(callTool(off, "create_draft", { to: ["rowan@example.com"], subject: "Hi", body: "Hi" }), /Drafts aren't turned on/);
  assert.equal(reached, 0, "nothing reached a server or an adapter");
});
