// The work and documents contracts against the registry: every source that provides one says so properly in its
// manifest and implements it in its server module, and nothing else claims it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf } from "../../netlify/lib/sources";
import { workInfo, workItemProblem, workSources, countsWorkFor, workCountsWords } from "./work";
import { documentsInfoProblem, documentsProviders, DOCUMENTS_WRITE_TOOLS } from "./documents";
import "./work.server";
import "./documents.server";

const provides = (id: string, cap: string) => SOURCE_MANIFESTS.find((m) => m.id === id)!.connections.some((c) => (c.provides as readonly string[]).includes(cap));

test("every work source words what it counts and implements it", () => {
  const ids = SOURCE_MANIFESTS.filter((m) => provides(m.id, "work")).map((m) => m.id);
  assert.deepEqual(workSources().map((s) => s.id), ids, "workSources lists every manifest that provides work");
  for (const id of ids) {
    assert.ok(workInfo(SOURCE_MANIFESTS.find((m) => m.id === id)!), `${id}: capabilities.work.kinds`);
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === id), "work"), `${id}: sources/${id}/server.ts implements work`);
    assert.ok(countsWorkFor(id));
  }
  for (const s of SOURCE_SERVERS) if (capabilityOf(s, "work")) assert.ok(ids.includes(s.id), `${s.id} implements work without providing it`);
  assert.equal(countsWorkFor("slack"), false);
  assert.equal(workCountsWords(["issues", "code-reviews"]), "the issues you closed and the pull requests you opened, merged and reviewed");
});

test("every documents source words itself and implements it", () => {
  const ids = SOURCE_MANIFESTS.filter((m) => provides(m.id, "documents")).map((m) => m.id);
  assert.deepEqual(documentsProviders().map((p) => p.id).sort(), [...ids].sort());
  for (const id of ids) {
    assert.equal(documentsInfoProblem(SOURCE_MANIFESTS.find((m) => m.id === id)!.capabilities.documents), null, id);
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === id), "documents"), `${id}: sources/${id}/server.ts implements documents`);
  }
  // Listed by name, as the note's menu shows them.
  const labels = documentsProviders().map((p) => p.label);
  assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual([...DOCUMENTS_WRITE_TOOLS].sort(), ["notion-create-pages", "notion-move-pages", "notion-update-page"]);
});

test("a work record is refused when it names a person, misses a field or has the wrong source", () => {
  const issue = { kind: "issue", source: "jira", id: "10001", title: "Ticket" };
  assert.equal(workItemProblem(issue), null);
  assert.equal(workItemProblem(issue, "jira"), null);
  assert.match(workItemProblem(issue, "linear")!, /not linear/);
  assert.match(workItemProblem({ ...issue, assignee: "Priya" })!, /names a person/);
  assert.match(workItemProblem({ ...issue, state_type: "In Review" })!, /state_type/);
  assert.match(workItemProblem({ ...issue, completed: "5 Nov" })!, /ISO/);
  assert.match(workItemProblem({ ...issue, source: "Jira Cloud" })!, /storage key/);
  assert.match(workItemProblem({ kind: "pr", source: "gitlab", id: "g/p!1", title: "MR", repo: "g/p", number: 1, role: "approved" })!, /role/);
  assert.equal(workItemProblem({ kind: "pr", source: "gitlab", id: "g/p!1", title: "MR", repo: "g/p", number: 1, role: "reviewed" }), null);
});

test("a documents manifest must word everything the app shows", () => {
  const ok = { noun: "doc", openIn: "Open in OneDrive", where: "in your Athena folder", undone: "Undone · in OneDrive's recycle bin", undoneToast: "Moved to OneDrive's recycle bin", setup: "Add OneDrive in Sources first", link: "https://onedrive.example.com/edit?id={id}" };
  assert.equal(documentsInfoProblem(ok), null);
  assert.match(documentsInfoProblem({ ...ok, openIn: "" })!, /openIn/);
  assert.match(documentsInfoProblem({ ...ok, noun: "file" })!, /noun/);
  assert.match(documentsInfoProblem({ ...ok, needsParent: true })!, /\{parent\}/);
  assert.match(documentsInfoProblem({ ...ok, link: "http://example.com/{id}" })!, /https/);
});

test("every chat source with drafts implements the chat.drafts port, and nothing else claims it", async () => {
  await import("./chat.server");
  const { chatInfoProblem } = await import("./chat");
  const ids = SOURCE_MANIFESTS.filter((m) => provides(m.id, "chat.drafts")).map((m) => m.id);
  assert.ok(ids.length);
  for (const id of ids) {
    const m = SOURCE_MANIFESTS.find((x) => x.id === id)!;
    assert.equal(chatInfoProblem(m), null, id);
    assert.ok(m.capabilities["chat.drafts"], `${id}: capabilities["chat.drafts"]`);
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === id), "chat.drafts"), `${id}: sources/${id}/server.ts implements chat.drafts`);
  }
  for (const s of SOURCE_SERVERS) if (capabilityOf(s, "chat.drafts")) assert.ok(ids.includes(s.id), `${s.id} implements chat.drafts without providing it`);
});
