// Gmail against the mail contract kit, on a stand-in for the Gmail API serving the kit's made-up mailbox.
import { mailContract, MAILBOX, type KitMessage } from "../../lib/capabilities/mail.test-kit";
import { GMAIL_TOOLS } from "../_shared/google/gmail";
import { type GoogleContext } from "../_shared/google/rest";
import { ToolInputError } from "../../netlify/lib/connectors/tool-kit";
import { guardMail, mailGuard } from "../../netlify/lib/connectors/mail-guard";
import type { MailRules } from "../../lib/mail-rules";

const LABELS: Record<KitMessage["folder"], string[]> = { inbox: ["INBOX"], news: ["Label_9"], archive: [] };
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const asGmail = (m: KitMessage) => ({
  id: m.id,
  threadId: m.threadId,
  labelIds: LABELS[m.folder],
  snippet: m.body.slice(0, 40),
  internalDate: String(Date.parse(m.date)),
  payload: {
    mimeType: "text/plain",
    headers: [
      { name: "From", value: `${m.fromName} <${m.from}>` },
      { name: "To", value: m.to },
      { name: "Subject", value: m.subject },
    ],
    body: { data: b64(m.body) },
  },
});

function ctx(mail: GoogleContext["mail"]): GoogleContext {
  return {
    email: "owner@example.com",
    mail,
    now: () => new Date("2026-11-06T12:00:00Z"),
    saveDraft: async <T>() => ({ id: "d1", message: { id: "m9", threadId: "t9" } }) as T,
    async get<T>(raw: string): Promise<T> {
      const p = new URL(raw).pathname.replace(/^\/gmail\/v1\/users\/me/, "");
      if (p === "/threads") return { threads: [...new Set(MAILBOX.map((m) => m.threadId))].map((id) => ({ id })) } as T;
      if (p === "/messages") return { messages: MAILBOX.map((m) => ({ id: m.id })) } as T;
      if (p === "/labels") return { labels: [{ id: "INBOX", name: "INBOX", type: "system" }, { id: "Label_9", name: "News", type: "user" }] } as T;
      const thread = /^\/threads\/(\w+)$/.exec(p);
      if (thread) return { id: thread[1], messages: MAILBOX.filter((m) => m.threadId === thread[1]).map(asGmail) } as T;
      const message = /^\/messages\/(\w+)$/.exec(p);
      if (message) return asGmail(MAILBOX.find((m) => m.id === message[1])!) as T;
      if (p === "/settings/sendAs") return { sendAs: [] } as T;
      throw new Error(`No stand-in for ${p}`);
    },
  };
}

async function run(c: GoogleContext, name: string, args: Record<string, unknown>) {
  try {
    return { text: JSON.stringify(await GMAIL_TOOLS.find((t) => t.name === name)!.run(c, args)), isError: false };
  } catch (error) {
    if (error instanceof ToolInputError) return { text: error.message, isError: true };
    throw error;
  }
}

mailContract({
  source: "gmail",
  news: { id: "Label_9", name: "News" },
  call(name, args, rules: MailRules) {
    const guard = mailGuard({ mail_rules: rules, mail_rules_unreadable: false });
    return guardMail(guard, name, args, (n, a) => run(ctx(guard), n, a));
  },
  draft: (args) => run(ctx(undefined), "create_draft", args),
});
