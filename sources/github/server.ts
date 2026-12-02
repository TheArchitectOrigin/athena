// GitHub's `work`: pull requests the owner opened, and other people's they reviewed or merged, read from GitHub's
// hosted MCP server with fixed arguments and parsed here (lib/capabilities/work.server.ts). No adapter: GitHub is
// reached only through MCP.
//
// Streams: "opened" (search author:me), "reviewed" (reviewed-by:me, someone else's) and "merged" (merged, involving
// me, someone else's; kept only once pull_request_read get says the owner merged it). Search has no "merged by"
// filter, so merged PRs involving the owner are each checked, and one merged by someone else is remembered (as a hash
// of its id and its updated time) so it isn't asked about again until it changes. Review counts come from
// pull_request_read get_reviews: a count, no names. Without pull_request_read the "merged" stream isn't read at all.
//
// Shapes (fixtures in netlify/lib/connectors/fixtures/work-tools.ts): get_me answers {login, ...};
// search_pull_requests answers the search API's {total_count, items} (each item an issue with
// pull_request.merged_at), or a bare list. No results may come back as items: null. The author may be user.login,
// author.login or a plain login, and the link html_url or url; pull_request_read get_reviews answers a list of
// reviews, each with user.login, state and submitted_at; get answers the PR with merged_by as a login (recorded
// 12 Nov) or, as the REST API has it, {login}.
import type { WorkPr } from "../../lib/capabilities/work";
import type { WorkSource } from "../../lib/capabilities/work.server";
import { defineServer } from "../../netlify/lib/sources";
import { clean, describeShape, fieldList, isObj, json, num, ShapeUnknown, str, time, type Obj } from "../../netlify/lib/connectors/work-parse";
import manifest from "./manifest";

const SOURCE = "github";

/** The owner's GitHub login, from get_me. */
export function githubMe(text: string): { login: string } {
  const body = json(text, "GitHub", "get_me");
  const login = isObj(body) ? str(body.login) : undefined;
  if (!login) throw new ShapeUnknown("GitHub", "get_me", describeShape(body));
  return { login };
}

/**
 * owner/repo and number from a PR's link ("https://github.com/o/r/pull/12"), which GitHub's servers put in html_url,
 * pull_request.html_url or url; else from the API's own url (https://api.github.com/repos/o/r/issues/12), or a
 * repository ("o/r", or {full_name}) beside a number.
 */
function prPlace(o: Obj): { repo: string; number: number; url: string } | null {
  const links = [str(o.html_url), isObj(o.pull_request) ? str((o.pull_request as Obj).html_url) : undefined, str(o.url)];
  for (const url of links) {
    const m = url ? /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(url) : null;
    if (m) return { repo: m[1], number: Number(m[2]), url: `https://github.com/${m[1]}/pull/${m[2]}` };
  }
  const api = str(o.url) ?? str(o.repository_url);
  const a = api ? /repos\/([^/]+\/[^/]+?)(?:\/(?:issues|pulls)\/(\d+))?\/?$/.exec(api) : null;
  const named = str(o.repository) ?? (isObj(o.repository) ? str((o.repository as Obj).full_name) ?? str((o.repository as Obj).nameWithOwner) : undefined);
  const repo = a?.[1] ?? (named && /^[^/\s]+\/[^/\s]+$/.test(named) ? named : undefined);
  const n = num(o.number) ?? (a?.[2] ? Number(a[2]) : undefined);
  if (repo && n) return { repo, number: n, url: `https://github.com/${repo}/pull/${n}` };
  return null;
}

/** The PR author's login, lower-cased: user.login, author.login, or either as a plain login. */
function prAuthor(o: Obj): string | undefined {
  for (const who of [o.user, o.author]) {
    const login = str(who) ?? (isObj(who) ? str((who as Obj).login) : undefined);
    if (login) return login.toLowerCase();
  }
  return undefined;
}

/**
 * One page of search_pull_requests. As "opened", only PRs whose author is the owner; as "reviewed" or "merged", only
 * PRs someone else opened (the owner's review or merge is the activity, and the author isn't kept). Returns what's
 * kept and how many the page held, for paging.
 */
export function githubPrs(text: string, me: { login: string }, role: WorkPr["role"]): { prs: WorkPr[]; read: number; total?: number } {
  const body = json(text, "GitHub", "search_pull_requests");
  // A search with no results can come back as items: null (how Go encodes an empty list) or with no items at all.
  const none = isObj(body) && (body.items === null || body.items === undefined) && (num(body.total_count) ?? 0) === 0 && ("total_count" in body || "items" in body);
  const list = Array.isArray(body) ? body : isObj(body) && Array.isArray(body.items) ? body.items : none ? [] : null;
  if (!Array.isArray(list)) throw new ShapeUnknown("GitHub", "search_pull_requests", describeShape(body));
  const mine = me.login.toLowerCase();
  const prs: WorkPr[] = [];
  for (const raw of list) {
    if (!isObj(raw)) throw new ShapeUnknown("GitHub", "search_pull_requests", describeShape(body));
    const place = prPlace(raw);
    const title = str(raw.title);
    const author = prAuthor(raw);
    if (!place || !title || !author) {
      const missing = [!place && "a link or repository and number", !title && "a title", !author && "an author"].filter(Boolean).join(", ");
      throw new ShapeUnknown("GitHub", "search_pull_requests", `a pull request without ${missing}, with fields: ${fieldList(raw)}`);
    }
    // Opened: the owner's own. Reviewed and merged: someone else's PR, where the owner's review or merge is the activity.
    if (role === "opened" ? author !== mine : author === mine) continue;
    const merged = time(raw.merged_at) ?? (isObj(raw.pull_request) ? time((raw.pull_request as Obj).merged_at) : undefined);
    prs.push(
      clean({
        kind: "pr",
        source: SOURCE,
        // A PR the owner merged for someone else is its own item, beside a review of the same PR.
        id: role === "merged" ? `${place.repo}#${place.number}:merged` : `${place.repo}#${place.number}`,
        repo: place.repo,
        number: place.number,
        title,
        url: place.url,
        role,
        opened: time(raw.created_at),
        merged,
        closed: time(raw.closed_at),
        updated: time(raw.updated_at),
        draft: raw.draft === true ? true : undefined,
      }),
    );
  }
  return { prs, read: list.length, ...(isObj(body) && num(body.total_count) !== undefined ? { total: num(body.total_count) } : {}) };
}

/**
 * pull_request_read get_reviews, reduced to what the owner did or got: how many reviews other people left (a count,
 * no names) and when the owner first reviewed it. Pending (unsubmitted) reviews don't count.
 */
export function githubReviews(text: string, me: { login: string }): { others: number; mine_first?: string } {
  const body = json(text, "GitHub", "pull_request_read");
  const list = Array.isArray(body) ? body : isObj(body) && Array.isArray(body.reviews) ? body.reviews : null;
  if (!Array.isArray(list)) throw new ShapeUnknown("GitHub", "pull_request_read", describeShape(body));
  const mine = me.login.toLowerCase();
  let others = 0;
  let first: string | undefined;
  for (const r of list) {
    if (!isObj(r)) throw new ShapeUnknown("GitHub", "pull_request_read", describeShape(body));
    if (str(r.state)?.toUpperCase() === "PENDING") continue;
    const who = isObj(r.user) ? str((r.user as Obj).login)?.toLowerCase() : undefined;
    const at = time(r.submitted_at);
    if (who === mine) {
      if (at && (!first || at < first)) first = at;
    } else others++;
  }
  return { others, ...(first ? { mine_first: first } : {}) };
}

/** pull_request_read get: did the owner merge it, and when. Unknown shape fails; a PR not merged says so. */
export function githubMergedBy(text: string, me: { login: string }): { mine: boolean; at?: string } {
  const body = json(text, "GitHub", "pull_request_read");
  if (!isObj(body) || (!("merged_by" in body) && !("merged" in body) && !("merged_at" in body))) throw new ShapeUnknown("GitHub", "pull_request_read", describeShape(body));
  const by = str(body.merged_by) ?? (isObj(body.merged_by) ? str((body.merged_by as Obj).login) : undefined);
  const at = time(body.merged_at);
  return by && by.toLowerCase() === me.login.toLowerCase() && at ? { mine: true, at } : { mine: false };
}

const ROLES = ["opened", "reviewed", "merged"] as const;
type Role = (typeof ROLES)[number];

/** The search for a role, from a day. */
function query(role: Role, login: string, day: string): string {
  if (role === "opened") return `is:pr author:${login} updated:>=${day}`;
  if (role === "reviewed") return `is:pr reviewed-by:${login} -author:${login} updated:>=${day}`;
  return `is:pr is:merged involves:${login} -author:${login} updated:>=${day}`;
}

export const githubWork: WorkSource = {
  needs: ["get_me", "search_pull_requests"],
  extra: ["pull_request_read"],
  // Who merged it is only in pull_request_read: without it, merges for others aren't read at all.
  streams: (allowed) => ROLES.filter((r) => r !== "merged" || allowed.has("pull_request_read")),
  me: async (call) => ({ id: githubMe(await call("get_me", {})).login }),
  async read(ctx, { stream, since, cursor, size }) {
    const role = stream as Role;
    if (!ROLES.includes(role)) throw new Error(`GitHub has no ${stream} stream`);
    const me = { login: ctx.me.id };
    const p = Number(cursor) || 1;
    const page = githubPrs(await ctx.call("search_pull_requests", { query: query(role, me.login, since.slice(0, 10)), sort: "updated", order: "desc", perPage: size, page: p }), me, role);
    const known = await ctx.known();
    const canReview = ctx.allowed.has("pull_request_read");
    const items: WorkPr[] = [];
    let newest: string | undefined;
    const seen = (pr: WorkPr) => {
      if (pr.updated && (!newest || pr.updated > newest)) newest = pr.updated;
    };
    for (const pr of page.prs) {
      const before = known.get(pr.id) as WorkPr | undefined;
      const [owner, repo] = pr.repo.split("/");
      if (role === "merged") {
        // Kept only once the PR itself says the owner merged it; checked again only when it changed.
        if (before && before.updated === pr.updated) {
          items.push(before);
          continue;
        }
        const k = ctx.key(pr.id);
        if (pr.updated && ctx.memo[k] === pr.updated) continue;
        if (ctx.lookups.left <= 0 || ctx.over()) continue;
        ctx.lookups.left--;
        const m = githubMergedBy(await ctx.call("pull_request_read", { method: "get", owner, repo, pullNumber: pr.number }), me);
        if (!m.mine) {
          if (pr.updated) ctx.memo[k] = pr.updated;
          continue;
        }
        const item: WorkPr = { ...pr, merged: m.at };
        items.push(item);
        known.set(item.id, item);
        seen(pr);
        continue;
      }
      const fresh = !before || before.updated !== pr.updated || (role === "opened" ? before.reviews === undefined : before.reviewed_at === undefined);
      let item: WorkPr = { ...pr, ...(before?.reviews !== undefined ? { reviews: before.reviews } : {}), ...(before?.reviewed_at ? { reviewed_at: before.reviewed_at } : {}) };
      if (fresh && canReview && ctx.lookups.left > 0 && !ctx.over()) {
        ctx.lookups.left--;
        const rv = githubReviews(await ctx.call("pull_request_read", { method: "get_reviews", owner, repo, pullNumber: pr.number, perPage: 100 }), me);
        item = role === "opened" ? { ...item, reviews: rv.others } : { ...item, ...(rv.mine_first ? { reviewed_at: rv.mine_first } : {}) };
      }
      items.push(item);
      known.set(item.id, item);
      seen(pr);
    }
    const more = page.read >= size && (page.total === undefined || p * size < page.total);
    return { items, read: page.read, ...(more ? { next: String(p + 1) } : {}), ...(newest ? { newest } : {}) };
  },
};

export default defineServer(manifest, { capabilities: { work: githubWork } });
