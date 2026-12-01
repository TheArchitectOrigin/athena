// Linear's `work`: issues assigned to the owner, read from Linear's hosted MCP server with fixed arguments and parsed
// here (lib/capabilities/work.server.ts). No adapter: Linear is reached only through MCP.
//
// Shapes (fixtures in netlify/lib/connectors/fixtures/work-tools.ts): get_user {query: "me"} answers the user as an
// object; list_issues answers {issues: [...], hasNextPage, cursor}, each issue with assignee and assigneeId, project,
// team, status, createdAt, startedAt, completedAt and estimate ({value, name} or a number). The GraphQL-style nesting
// ({issues: {nodes}}, {assignee: {id}}, pageInfo) reads the same.
//
// Linear's tools say who an issue is assigned to but not who closed it, so an issue closed by the owner but assigned to
// someone else isn't counted: finding one would mean reading the whole team's issues.
import type { WorkIssue } from "../../lib/capabilities/work";
import type { WorkSource } from "../../lib/capabilities/work.server";
import { defineServer } from "../../netlify/lib/sources";
import { clean, describeShape, fieldList, idOf, isObj, json, nameOf, num, ShapeUnknown, str, time, type Obj } from "../../netlify/lib/connectors/work-parse";
import manifest from "./manifest";

const SOURCE = "linear";

/** Linear's state types, onto the contract's. Triage is a backlog Linear hasn't sorted yet. */
const STATE_TYPES: Record<string, string> = { triage: "backlog", backlog: "backlog", unstarted: "unstarted", started: "started", completed: "completed", canceled: "canceled", cancelled: "canceled" };

/** The owner's own Linear user id, from get_user {query: "me"}. */
export function linearMe(text: string): { id: string } {
  const body = json(text, "Linear", "get_user");
  const o = isObj(body) && isObj(body.user) ? body.user : body;
  const id = isObj(o) ? str(o.id) : undefined;
  if (!id) throw new ShapeUnknown("Linear", "get_user", describeShape(body));
  return { id };
}

/**
 * One page of list_issues: the owner's issues only (assigned to them), and where the next page starts. An issue
 * assigned to someone else, or to no one, is never returned, whatever the tool sent.
 */
export function linearIssues(text: string, me: { id: string }): { issues: WorkIssue[]; read: number; next?: string; newest?: string } {
  const body = json(text, "Linear", "list_issues");
  const list = Array.isArray(body) ? body : isObj(body) && Array.isArray(body.issues) ? body.issues : isObj(body) && isObj(body.issues) && Array.isArray((body.issues as Obj).nodes) ? (body.issues as Obj).nodes : null;
  if (!Array.isArray(list)) throw new ShapeUnknown("Linear", "list_issues", describeShape(body));
  const issues: WorkIssue[] = [];
  let newest: string | undefined;
  for (const raw of list) {
    if (!isObj(raw)) throw new ShapeUnknown("Linear", "list_issues", describeShape(body));
    const id = str(raw.id);
    const title = str(raw.title);
    if (!id || !title) throw new ShapeUnknown("Linear", "list_issues", `an issue with fields: ${fieldList(raw)}`);
    const updated = time(raw.updatedAt);
    if (updated && (!newest || updated > newest)) newest = updated;
    // Own activity only: the assignee must be the owner, by id.
    if (idOf(raw, "assignee") !== me.id) continue;
    const estimate = isObj(raw.estimate) ? num((raw.estimate as Obj).value) : num(raw.estimate);
    const status = isObj(raw.state) ? raw.state : raw.status;
    const type = (isObj(status) ? str((status as Obj).type) : str(raw.statusType))?.toLowerCase();
    issues.push(
      clean({
        kind: "issue",
        source: SOURCE,
        id,
        identifier: str(raw.identifier),
        title,
        url: str(raw.url),
        project: nameOf(raw.project),
        project_id: idOf(raw, "project"),
        team: nameOf(raw.team),
        state: nameOf(status),
        state_type: type ? STATE_TYPES[type] : undefined,
        created: time(raw.createdAt),
        started: time(raw.startedAt),
        completed: time(raw.completedAt),
        canceled: time(raw.canceledAt),
        updated,
        estimate,
      }),
    );
  }
  const next = isObj(body) && body.hasNextPage !== false ? str(body.cursor) ?? str(body.nextCursor) ?? (isObj(body.pageInfo) && (body.pageInfo as Obj).hasNextPage ? str((body.pageInfo as Obj).endCursor) : undefined) : undefined;
  return { issues, read: list.length, ...(next ? { next } : {}), ...(newest ? { newest } : {}) };
}

export const linearWork: WorkSource = {
  needs: ["get_user", "list_issues"],
  streams: () => ["issues"],
  me: async (call) => linearMe(await call("get_user", { query: "me" })),
  async read(ctx, { since, cursor, size }) {
    const page = linearIssues(await ctx.call("list_issues", { assignee: "me", updatedAt: since, orderBy: "updatedAt", limit: size, includeArchived: true, ...(cursor ? { cursor } : {}) }), ctx.me);
    return { items: page.issues, read: page.read, ...(page.next ? { next: page.next } : {}), ...(page.newest ? { newest: page.newest } : {}) };
  },
};

export default defineServer(manifest, { capabilities: { work: linearWork } });
