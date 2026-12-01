// GitHub's `work` on the contract kit (lib/capabilities/work.test-kit.ts), with made-up pull requests: the owner's
// own, a teammate's the owner reviewed, one the owner merged for a teammate and one someone else merged.
import * as W from "../../netlify/lib/connectors/fixtures/work-tools";
import { workContract } from "../../lib/capabilities/work.test-kit";
import manifest from "./manifest";
import { githubWork } from "./server";

const PRS = [
  W.searchItem({ repo: "acme/app", number: 211, title: "Home's headline follows the day", author: W.ME, created: "2026-11-11T14:52:55Z", updated: "2026-11-11T15:55:06Z", merged: "2026-11-11T15:55:05Z", closed: "2026-11-11T15:55:06Z" }),
  W.searchItem({ repo: "acme/app", number: 212, title: "Draft: saved cards", author: W.ME, created: "2026-11-12T09:00:00Z", updated: "2026-11-12T09:00:00Z", draft: true }),
  W.searchItem({ repo: "acme/app", number: 213, title: "Card icons", author: W.ME, created: "2026-11-12T10:00:00Z", updated: "2026-11-12T10:00:00Z" }),
  W.searchItem({ repo: "acme/api", number: 40, title: "Someone else's change", author: "priya-teammate", created: "2026-11-10T09:00:00Z", updated: "2026-11-11T09:00:00Z" }),
  W.searchItem({ repo: "acme/api", number: 41, title: "Priya's fix", author: "priya-teammate", created: "2026-11-10T09:00:00Z", updated: "2026-11-11T12:00:00Z", merged: "2026-11-11T12:00:00Z", closed: "2026-11-11T12:00:00Z" }),
  W.searchItem({ repo: "acme/api", number: 42, title: "Priya's other fix", author: "priya-teammate", created: "2026-11-10T09:00:00Z", updated: "2026-11-11T13:00:00Z", merged: "2026-11-11T13:00:00Z", closed: "2026-11-11T13:00:00Z" }),
];

workContract(manifest, githubWork, {
  answer(tool, args) {
    if (tool === "get_me") return W.GITHUB_ME;
    if (tool === "search_pull_requests") {
      const q = String(args.query);
      const opened = !q.includes("-author:");
      const merged = q.includes("is:merged");
      // A loose search also returns the owner's own PR for the other roles: the parser must drop it.
      const kept = PRS.filter((p) => (opened ? p.user.login === W.ME : merged ? !!p.pull_request.merged_at : true));
      const size = Number(args.perPage);
      const page = Number(args.page);
      return W.searchReply(kept.slice((page - 1) * size, page * size), kept.length);
    }
    if (tool === "pull_request_read" && args.method === "get") return W.prGet({ merged_by: args.pullNumber === 41 ? W.ME : "lee-teammate" });
    if (tool === "pull_request_read") return W.reviewsReply([{ login: "priya-teammate", state: "APPROVED", at: "2026-11-11T15:00:00Z" }, { login: W.ME, state: "COMMENTED", at: "2026-11-11T09:30:00Z" }]);
    throw new Error(`GitHub has no ${tool} here`);
  },
  mine: { opened: ["acme/app#211", "acme/app#212", "acme/app#213"], reviewed: ["acme/api#40"], merged: ["acme/api#41:merged"] },
  never: ["priya-teammate", "lee-teammate", "A long description"],
});
