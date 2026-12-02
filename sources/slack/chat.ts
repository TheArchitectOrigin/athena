/**
 * Slack as a chat service (lib/capabilities/chat.ts): how a person's Slack identity looks, the link that opens a DM
 * with them, and how a Slack draft reads. Pure, so the app and the server share it.
 *
 * A Slack identity as saved: a member ID (U…/W…), "T…/U…" or "T…:U…" with the workspace, or a handle. Slack links
 * can't carry text, so the draft sheet copies the words before it opens the DM.
 */
import type { ChatDraftsMeta, ChatMeta } from "../../lib/capabilities/chat";

const enc = encodeURIComponent;

/** A Slack identity as saved, in parts. */
export function parseSlackIdentity(raw: string): { user: string | null; team: string | null; handle: string | null } {
  const s = raw.trim();
  const pair = s.match(/^(T[A-Z0-9]{6,})[/:](?:@)?([UW][A-Z0-9]{6,})$/i);
  if (pair) return { team: pair[1].toUpperCase(), user: pair[2].toUpperCase(), handle: null };
  // A link someone pasted: app.slack.com/client/T…/U… or …/team/U….
  const fromUrl = s.match(/\/(T[A-Z0-9]{6,})\/(?:.*?\/)?([UWD][A-Z0-9]{6,})\b/i);
  if (fromUrl) return { team: fromUrl[1].toUpperCase(), user: fromUrl[2].toUpperCase(), handle: null };
  const id = s.replace(/^@/, "");
  // Athena saves identities lowercased, so case doesn't decide it: a member ID is U or W, eight or more
  // letters and digits, with a digit in it. A handle like "william" or "ursula" isn't one.
  if (/^[UW][A-Z0-9]{7,}$/i.test(id) && /\d/.test(id)) return { user: id.toUpperCase(), team: null, handle: null };
  return { user: null, team: null, handle: id || null };
}

/**
 * Open the DM with them in Slack: the app's own link with the workspace, or Slack's redirect, which finds the
 * workspace itself. A handle alone can't be opened, so that's null (the sheet offers Open Slack instead).
 */
export function slackDmLink(identity: string | null | undefined, team: string | null = null): string | null {
  if (!identity) return null;
  const parsed = parseSlackIdentity(identity);
  if (!parsed.user) return null;
  const workspace = parsed.team ?? team;
  // A D… id is the DM itself (from a pasted link); U…/W… is the person.
  if (workspace) return `slack://${parsed.user.startsWith("D") ? "channel" : "user"}?team=${enc(workspace)}&id=${enc(parsed.user)}`;
  return `https://slack.com/app_redirect?channel=${enc(parsed.user)}`;
}

/** Slack itself, when there's no DM to open. */
export const SLACK_OPEN = "slack://open";

/** For a Slack DM: short and plain, work-friendly. */
export const SLACK_STYLE = `How to write the Slack message:
- Write as the owner, in the first person, to a colleague or someone they work with. One to three sentences, under 500 characters. British English.
- Short and plain: say the point first. Open with "Hi Priya" or just the point; no sign-off, no name at the end, no "Hope you're well".
- No Markdown headings or bold. A short list only for separate items, like three links.
- No em dashes (— or --). None of: delve, leverage, robust, seamless, pivotal, crucial, synergy, "in order to", "it's worth noting", "circle back", "touch base".
- Only say what the context supports. If the owner has to add something before sending, leave one short note in square brackets where it goes, like [link the doc].`;

export const slackChat: ChatMeta = {
  handleHint: "Their Slack member ID",
  looksLike: (raw) => raw.trim().startsWith("@"),
  normalise: (raw) => raw.trim().replace(/^@/, "").toLowerCase(),
  display: (value) => `@${value}`,
  sampleHandle: "U04SAMPLE1",
};

export const slackDrafts: ChatDraftsMeta = {
  noun: "Slack message",
  sub: "Copies it and opens the DM",
  style: SLACK_STYLE,
  maxChars: 600,
  lists: true,
  resolved: (handle) => !!parseSlackIdentity(handle).user,
  link: (handle) => slackDmLink(handle),
  open: SLACK_OPEN,
  needsHandle: "Add their member ID to open the chat with them.",
};
