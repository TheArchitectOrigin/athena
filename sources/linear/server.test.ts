// Linear's `work` on the contract kit (lib/capabilities/work.test-kit.ts), with made-up issues: the owner's own, a
// teammate's and an unassigned one, two to a page.
import * as W from "../../netlify/lib/connectors/fixtures/work-tools";
import { workContract } from "../../lib/capabilities/work.test-kit";
import manifest from "./manifest";
import { linearWork } from "./server";

const ISSUES = [
  W.linearIssue({ n: 1, title: "Card form validates postcodes", created: "2026-11-02T09:00:00.000Z", started: "2026-11-03T09:00:00.000Z", completed: "2026-11-05T16:00:00.000Z", estimate: 3 }),
  W.linearIssue({ n: 2, title: "Priya's refactor", assigneeId: W.TEAMMATE_ID, created: "2026-11-02T09:00:00.000Z", completed: "2026-11-06T10:00:00.000Z" }),
  W.linearIssue({ n: 3, title: "Nobody's yet", assigneeId: null, created: "2026-11-04T09:00:00.000Z" }),
  W.linearIssue({ n: 4, title: "Retry webhooks", project: "Billing", created: "2026-11-06T09:00:00.000Z", started: "2026-11-06T10:00:00.000Z", updated: "2026-11-07T08:00:00.000Z" }),
  W.linearIssue({ n: 5, title: "Archive old carts", status: "Cancelled", created: "2026-10-01T09:00:00.000Z" }),
];

workContract(manifest, linearWork, {
  answer(tool, args) {
    if (tool === "get_user") return W.LINEAR_ME;
    if (tool === "list_issues") {
      const start = Number(args.cursor ?? 0);
      const size = Number(args.limit);
      return W.linearReply(ISSUES.slice(start, start + size), start + size < ISSUES.length ? String(start + size) : undefined);
    }
    throw new Error(`Linear has no ${tool} here`);
  },
  mine: { issues: [ISSUES[0].id, ISSUES[3].id, ISSUES[4].id] },
  never: ["Priya", W.TEAMMATE_ID, "teammate's own words", "Nobody's yet"],
});
