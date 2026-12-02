// Any source that implements `work` counts on the Work page, with nothing in the driver, the store or the page knowing
// its name. A made-up Jira source (its tools answer from fixtures in this file; Jira has no source folder yet) is added
// to the work sync, read by the real driver into work_items under its own storage key (migration 0102), and its
// closed issues show in the Work page's numbers beside the kinds it counts.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test netlify/lib/connectors/work-any-source.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Empties work_items and the connector tables first.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { WorkIssue } from "../../../lib/capabilities/work";
import type { WorkSource } from "../../../lib/capabilities/work.server";
import { describeShape, isObj, json, ShapeUnknown, str, time, type Obj } from "./work-parse";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}

const OWNER = "acc-owner-0001";
const TEAMMATE = "acc-teammate-0002";

/** A Jira issue as a JQL search gives it: key, summary, status category, resolution date, assignee by account id. */
const jiraIssue = (n: number, o: { assignee: string; category: "new" | "indeterminate" | "done"; created: string; resolved?: string; project?: string }) => ({
  id: String(10_000 + n),
  key: `SHOP-${n}`,
  self: `https://acme.atlassian.example.com/rest/api/3/issue/${10_000 + n}`,
  fields: {
    summary: n === 3 ? "A teammate's ticket" : `Ticket ${n}`,
    description: "Words about the work, never kept.",
    status: { name: o.category === "done" ? "Done" : o.category === "new" ? "To Do" : "In Progress", statusCategory: { key: o.category } },
    assignee: { accountId: o.assignee, displayName: o.assignee === OWNER ? "Sam Owner" : "Priya Teammate" },
    project: { key: "SHOP", name: o.project ?? "Shop" },
    created: o.created,
    updated: o.resolved ?? o.created,
    resolutiondate: o.resolved ?? null,
  },
});

const ISSUES = [
  jiraIssue(1, { assignee: OWNER, category: "done", created: "2026-11-02T09:00:00.000Z", resolved: "2026-11-04T15:00:00.000Z" }),
  jiraIssue(2, { assignee: OWNER, category: "done", created: "2026-11-03T09:00:00.000Z", resolved: "2026-11-06T11:00:00.000Z", project: "Returns" }),
  jiraIssue(3, { assignee: TEAMMATE, category: "done", created: "2026-11-03T09:00:00.000Z", resolved: "2026-11-05T11:00:00.000Z" }),
  jiraIssue(4, { assignee: OWNER, category: "indeterminate", created: "2026-11-09T09:00:00.000Z" }),
];

const CATEGORY: Record<string, string> = { new: "unstarted", indeterminate: "started", done: "completed" };

/** What sources/jira/server.ts would hold: Atlassian's MCP tools, a pinned parser, issues assigned to the owner. */
const jiraWork: WorkSource = {
  needs: ["atlassianUserInfo", "searchJiraIssuesUsingJql"],
  streams: () => ["issues"],
  async me(call) {
    const body = json(await call("atlassianUserInfo", {}), "Jira", "atlassianUserInfo");
    const id = isObj(body) ? str(body.account_id) : undefined;
    if (!id) throw new ShapeUnknown("Jira", "atlassianUserInfo", describeShape(body));
    return { id };
  },
  async read(ctx, { since, cursor, size }) {
    const jql = `assignee = currentUser() AND updated >= "${since.slice(0, 10)}" ORDER BY updated DESC`;
    const body = json(await ctx.call("searchJiraIssuesUsingJql", { jql, maxResults: size, ...(cursor ? { nextPageToken: cursor } : {}) }), "Jira", "searchJiraIssuesUsingJql");
    if (!isObj(body) || !Array.isArray(body.issues)) throw new ShapeUnknown("Jira", "searchJiraIssuesUsingJql", describeShape(body));
    const items: WorkIssue[] = [];
    for (const raw of body.issues as Obj[]) {
      const f = raw.fields as Obj;
      if ((f.assignee as Obj | null)?.accountId !== ctx.me.id) continue;
      const category = str(((f.status as Obj).statusCategory as Obj).key)!;
      items.push({
        kind: "issue",
        source: "jira",
        id: str(raw.id)!,
        identifier: str(raw.key),
        title: str(f.summary)!,
        project: str((f.project as Obj).name),
        state: str((f.status as Obj).name),
        state_type: CATEGORY[category],
        created: time(f.created),
        // Jira has no start time: cycle time leaves these issues out, as Linear's without one.
        ...(category === "done" && time(f.resolutiondate) ? { completed: time(f.resolutiondate) } : {}),
        updated: time(f.updated),
      });
    }
    const next = str(body.nextPageToken);
    return { items, read: body.issues.length, ...(next ? { next } : {}) };
  },
};

test("a made-up Jira source counts on the Work page", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const C = await import("../../../lib/connectors");
  const { qRaw } = await import("../../../lib/db");
  const { syncWork, useWorkOpener, useWorkSources, countsWork } = await import("./work-sync");
  const { readWorkItems } = await import("../../../lib/work");
  const { workData } = await import("../../../lib/work-data");
  type Open = import("./mcp-client").OpenConnector;

  for (const t of ["work_items", "collected_items", "collection_runs", "collections", "connectors"]) await qRaw(`DELETE FROM ${t}`);
  await qRaw(`DELETE FROM settings WHERE key LIKE 'work\\_sync.%'`);
  await qRaw(`INSERT INTO settings (key, value) VALUES ('timezone', '"Europe/London"') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);

  const calls: string[] = [];
  const client = {
    async callTool({ name, arguments: args }: { name: string; arguments: Record<string, unknown> }) {
      calls.push(name);
      const text = (t: string) => ({ content: [{ type: "text", text: t }], isError: false });
      if (name === "atlassianUserInfo") return text(JSON.stringify({ account_id: OWNER, name: "Sam Owner", email: "sam@example.com" }));
      const start = Number(args.nextPageToken ?? 0);
      const size = Number(args.maxResults);
      const next = start + size < ISSUES.length ? String(start + size) : undefined;
      return text(JSON.stringify({ issues: ISSUES.slice(start, start + size), ...(next ? { nextPageToken: next } : {}) }));
    },
    async listTools() {
      return { tools: [] };
    },
  };

  try {
    assert.equal(countsWork({ provider: "jira" }), false, "nothing counts Jira until a source implements it");
    useWorkSources({ jira: jiraWork });
    assert.equal(countsWork({ provider: "jira" }), true);
    const jira = await C.createConnector({ name: "Jira", provider: "jira", url: "https://mcp.atlassian.example.com/v1/mcp", auth_type: "token", secrets: { token: "jira_x" } });
    await C.saveConnectorTools(jira.id, ["atlassianUserInfo", "searchJiraIssuesUsingJql"].map((n) => ({ name: n, description: "", access: "read" as const })));
    await qRaw(`UPDATE connectors SET allowed_tools = ARRAY['atlassianUserInfo', 'searchJiraIssuesUsingJql'] WHERE id = $1`, [jira.id]);
    await C.setConnectorStatus(jira.id, "connected");
    await C.upsertCollection(undefined, { recipe: "work-sync", name: "Your work, counted", source: "work-sync", connector_ids: [jira.id], schedule: "hourly", every_hours: 1 });
    useWorkOpener(async (id) => ({ connector: (await C.getConnector(id))!, client, close: async () => undefined }) as unknown as Open);

    const r = await syncWork(jira.id, { budgetMs: 60_000, clock: () => Date.parse("2026-11-12T10:00:00Z") });
    assert.equal(r.state, "checked", r.message ?? "");
    assert.equal(r.issues, 3, "the owner's three, never the teammate's");
    assert.equal(calls.filter((c) => c === "searchJiraIssuesUsingJql").length, 1, "one page of fifty");

    // Stored under Jira's own storage key, which migration 0102 allows.
    const rows = await qRaw<{ source: string; kind: string }>(`SELECT source, kind FROM work_items`);
    assert.deepEqual([...new Set(rows.map((x) => `${x.source}/${x.kind}`))], ["jira/issue"]);
    const items = (await readWorkItems({ source: "jira" })).items;
    assert.ok(!JSON.stringify(items).includes("Priya") && !JSON.stringify(items).includes("never kept"));

    // The Work page counts them like any other issues, and knows only that issues are counted.
    const page = await workData("month", "2026-11-12", "Europe/London");
    assert.equal(page.count.issues_closed, 2);
    assert.deepEqual(page.kinds, { issues: true, "code-reviews": false });
    assert.equal(page.code, null);
    assert.deepEqual(page.projects.map((p) => [p.name, p.issues_closed]), [["Returns", 1], ["Shop", 1]]);
    assert.equal(page.days, 2);
  } finally {
    useWorkOpener(null);
    useWorkSources(null);
  }
});
