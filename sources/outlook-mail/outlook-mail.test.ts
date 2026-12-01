// Outlook mail against the mail contract kit, on a stand-in for Microsoft Graph serving the kit's made-up mailbox.
import { mailContract, MAILBOX, type KitMessage } from "../../lib/capabilities/mail.test-kit";
import { OUTLOOK_MAIL_TOOLS } from "../../netlify/lib/connectors/microsoft-mail";
import { ToolInputError } from "../../netlify/lib/connectors/google-api";
import type { GraphContext } from "../../netlify/lib/connectors/microsoft-graph";
import { guardMail, mailGuard } from "../../netlify/lib/connectors/mail-guard";

const WELL_KNOWN: Record<string, string> = { inbox: "inbox-id", sentitems: "sent-id", drafts: "drafts-id", deleteditems: "trash-id", junkemail: "junk-id", archive: "archive-id" };
const FOLDER: Record<KitMessage["folder"], string> = { inbox: "inbox-id", news: "news-id", archive: "archive-id" };
const asGraph = (m: KitMessage) => ({
  id: m.id,
  conversationId: m.threadId,
  parentFolderId: FOLDER[m.folder],
  subject: m.subject,
  from: { emailAddress: { address: m.from, name: m.fromName } },
  toRecipients: [{ emailAddress: { address: m.to } }],
  receivedDateTime: m.date,
  bodyPreview: m.body,
  isRead: true,
  body: { contentType: "text", content: m.body },
  webLink: `https://outlook.office.com/mail/id/${m.id}`,
});

function ctx(mail: GraphContext["mail"]): GraphContext {
  return {
    email: "owner@example.com",
    mail,
    now: () => new Date("2026-11-06T12:00:00Z"),
    saveDraft: async <T>() => ({ id: "d1", conversationId: "t9", webLink: "https://outlook.office.com/mail/id/d1" }) as T,
    async get<T>(raw: string): Promise<T> {
      const u = new URL(raw);
      const p = u.pathname.replace(/^\/v1\.0/, "");
      const known = /^\/me\/mailFolders\/(\w+)$/.exec(p);
      if (known && WELL_KNOWN[known[1]]) return { id: WELL_KNOWN[known[1]] } as T;
      if (p === "/me/mailFolders") return { value: [{ id: "inbox-id", displayName: "Inbox" }, { id: "news-id", displayName: "News" }, { id: "archive-id", displayName: "Archive" }] } as T;
      const one = /^\/me\/messages\/(\w+)$/.exec(p);
      if (one) return asGraph(MAILBOX.find((m) => m.id === one[1])!) as T;
      const inFolder = /^\/me\/mailFolders\/([\w-]+)\/messages$/.exec(p);
      if (inFolder || p === "/me/messages") {
        const folder = inFolder ? (WELL_KNOWN[inFolder[1]] ?? inFolder[1]) : null;
        const conv = /conversationId eq '(\w+)'/.exec(u.searchParams.get("$filter") ?? "");
        return { value: MAILBOX.filter((m) => (!folder || FOLDER[m.folder] === folder) && (!conv || m.threadId === conv[1])).map(asGraph).reverse() } as T;
      }
      throw new Error(`No stand-in for ${p}`);
    },
  };
}

async function run(c: GraphContext, name: string, args: Record<string, unknown>) {
  try {
    return { text: JSON.stringify(await OUTLOOK_MAIL_TOOLS.find((t) => t.name === name)!.run(c, args)), isError: false };
  } catch (error) {
    if (error instanceof ToolInputError) return { text: error.message, isError: true };
    throw error;
  }
}

mailContract({
  source: "outlook-mail",
  news: { id: "news-id", name: "News" },
  call(name, args, rules) {
    const guard = mailGuard({ mail_rules: rules, mail_rules_unreadable: false });
    return guardMail(guard, name, args, (n, a) => run(ctx(guard), n, a));
  },
  draft: (args) => run(ctx(undefined), "create_draft", args),
});
