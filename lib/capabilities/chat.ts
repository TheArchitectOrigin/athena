/**
 * The chat capabilities: `chat` (people have a handle on the service, so Athena can recognise them there) and
 * `chat.drafts` (a message drafted for the owner to send there themselves). Pure: types, the registry's chat sources
 * and the draft channel ids, shared by the server, the app and the tests.
 *
 * A person's handle is an identity of kind "chat" that names its source by storage key: (chat, <storage key>, priya). A draft
 * on one goes to the channel `chat:<storage key>`. Everything about one service (its name, how a handle looks, the
 * link that opens a chat, how a message there reads) is in its manifest's `chat` and `chat.drafts` entries, so a new
 * service needs no change outside its own folder. Athena never sends: the owner presses Send in the service's app.
 */
import type { SourceManifest } from "../sources/types";
import { SOURCE_MANIFESTS } from "#sources/index";
import { storageKeyOf } from "../sources/types";

// ---------- What a manifest says ----------

/** `capabilities.chat`: how the service's handles look. */
export interface ChatMeta {
  /** The To field's placeholder in a draft, and a hint wherever a handle is typed: "Their member ID". */
  handleHint: string;
  /** Typed into "Also known as": whether it looks like one of this service's handles ("@priya"). */
  looksLike?(raw: string): boolean;
  /** The comparable form of a handle, as it's saved and matched. Lowercase, so a typed one matches a saved one. */
  normalise(raw: string): string;
  /** A saved handle as a person's page shows it: "@priya". */
  display(value: string): string;
  /** A made-up handle sample mode's drafts go to. */
  sampleHandle: string;
}

/** `capabilities["chat.drafts"]`: drafting a message there. */
export interface ChatDraftsMeta {
  /** A message there: "<Name> message". Starts with the service's name. */
  noun: string;
  /** One line under its switch in Settings → Features → Drafts: what happens when you send it. */
  sub: string;
  /** How a draft there is written: the system prompt's rules, with "British English." where the owner's language goes. */
  style: string;
  /** Longer than this and it reads like an email. */
  maxChars: number;
  /** A short list is fine there (three links). */
  lists?: true;
  /** A handle specific enough to open the chat with them (a member ID, not only a name). Drafts look one up when it isn't. */
  resolved(handle: string): boolean;
  /** The link that opens the chat with them, or null when the handle can't (the sheet opens the app instead). It can't carry the words: the sheet copies them first. */
  link(handle: string | null): string | null;
  /** The service's app, when there's no chat to open. */
  open: string;
  /** Said under the draft when the handle can't open the chat: "Add their member ID to open the chat with them." */
  needsHandle: string;
  /** A catch-up's source that was a conversation there. Unset: one that has its storage key or id in it. */
  interactionSource?: RegExp;
}

// ---------- The registry ----------

/** A chat source, as core reads it. */
export interface ChatSource {
  id: string;
  /** Its storage key: what identities and draft channels name it by. */
  key: string;
  /** Its name, the manifest's label. */
  name: string;
  chat: ChatMeta;
  /** Set when drafts can go there. */
  drafts: ChatDraftsMeta | null;
}

let manifests: readonly Pick<SourceManifest, "id" | "label" | "capabilities">[] = SOURCE_MANIFESTS;

/** Tests: read these manifests in place of the registry. Returns the undo. */
export function useChatManifests(list: readonly Pick<SourceManifest, "id" | "label" | "capabilities">[]): () => void {
  const before = manifests;
  manifests = list;
  return () => void (manifests = before);
}

/** Every source whose people have a handle, in the registry's order. */
export function chatSources(): ChatSource[] {
  return manifests.flatMap((m) => {
    const chat = m.capabilities.chat as ChatMeta | undefined;
    if (!chat) return [];
    const drafts = (m.capabilities["chat.drafts"] as ChatDraftsMeta | undefined) ?? null;
    return [{ id: m.id, key: storageKeyOf(m.id), name: m.label, chat, drafts }];
  });
}

/** The chat source with this storage key, if there is one. */
export const chatSource = (key: string | null | undefined): ChatSource | undefined => (key ? chatSources().find((s) => s.key === key) : undefined);

// ---------- Draft channels ----------

/** A draft channel that isn't a chat service. */
export type CoreChannel = "email" | "text" | "whatsapp" | "telegram";
export const CORE_CHANNELS: readonly CoreChannel[] = ["email", "text", "whatsapp", "telegram"];
/** A chat service's draft channel: `chat:<storage key>`. */
export type ChatChannel = `chat:${string}`;
/** Every way a draft can go out. */
export type MessageChannel = CoreChannel | ChatChannel;

export const chatChannel = (key: string): ChatChannel => `chat:${key}`;
/** The storage key a chat channel names, or null for another channel. */
export const chatKeyOf = (channel: string | null | undefined): string | null => (channel?.startsWith("chat:") ? channel.slice(5) || null : null);

/** Chat services drafts can go to, as channels, in the registry's order. */
export const chatChannels = (): ChatChannel[] => chatSources().flatMap((s) => (s.drafts ? [chatChannel(s.key)] : []));

/** Every draft channel, in the order the apps are listed: the core ones, then each chat service. */
export const draftChannelOrder = (): MessageChannel[] => [...CORE_CHANNELS, ...chatChannels()];

/**
 * A channel as sent or stored, checked: a known one, or a chat service's storage key on its own as saved before chat
 * channels had the `chat:` prefix (a key "k" → "chat:k"). Null for anything else.
 */
export function readChannel(raw: unknown): MessageChannel | null {
  if (typeof raw !== "string") return null;
  if ((CORE_CHANNELS as readonly string[]).includes(raw)) return raw as CoreChannel;
  const key = chatKeyOf(raw) ?? raw;
  return chatSource(key)?.drafts ? chatChannel(key) : null;
}

/** The chat source a channel goes to, with its drafts entry. */
export function chatDraftsOf(channel: string | null | undefined): (ChatSource & { drafts: ChatDraftsMeta }) | null {
  const s = chatSource(chatKeyOf(channel));
  return s?.drafts ? (s as ChatSource & { drafts: ChatDraftsMeta }) : null;
}

const CORE_LABEL: Record<CoreChannel, string> = { email: "Email", text: "Text", whatsapp: "WhatsApp", telegram: "Telegram" };
const CORE_NOUN: Record<CoreChannel, string> = { email: "email", text: "text message", whatsapp: "WhatsApp message", telegram: "Telegram message" };

/** A channel's name on its chip and switch: "Email", "WhatsApp", or a chat service's name. */
export const channelLabel = (c: MessageChannel): string => (c in CORE_LABEL ? CORE_LABEL[c as CoreChannel] : chatDraftsOf(c)?.name ?? "Message");

/** What a message on it is called: "text message", "WhatsApp message", or a chat service's noun. */
export const channelNoun = (c: MessageChannel): string => (c in CORE_NOUN ? CORE_NOUN[c as CoreChannel] : chatDraftsOf(c)?.drafts.noun ?? "message");

/** What a draft on it is, in a step or a receipt: "Email", "Text", "WhatsApp", "Telegram message", or a chat service's noun. */
export const draftWhat = (c: MessageChannel): string => (c === "telegram" || chatKeyOf(c) ? channelNoun(c).replace(/^./, (x) => x.toUpperCase()) : channelLabel(c));

// ---------- Checks ----------

/** What's wrong with a manifest's chat entries, or null. */
export function chatInfoProblem(m: Pick<SourceManifest, "label" | "capabilities">): string | null {
  const chat = m.capabilities.chat as ChatMeta | undefined;
  const drafts = m.capabilities["chat.drafts"] as ChatDraftsMeta | undefined;
  if (drafts && !chat) return "chat.drafts needs chat: drafts go to a handle";
  if (!chat) return null;
  if (!chat.handleHint?.trim() || !chat.sampleHandle?.trim()) return "chat.handleHint and chat.sampleHandle";
  if (typeof chat.normalise !== "function" || typeof chat.display !== "function") return "chat.normalise and chat.display";
  if (!drafts) return null;
  if (!drafts.noun.startsWith(m.label)) return `chat.drafts.noun starts with "${m.label}"`;
  if (!drafts.sub.trim() || !drafts.needsHandle.trim()) return "chat.drafts.sub and needsHandle";
  if (!drafts.style.includes("British English.")) return 'chat.drafts.style says "British English." where the owner\'s language goes';
  if (!(drafts.maxChars > 0)) return "chat.drafts.maxChars";
  if (!/^[a-z][a-z0-9+.-]*:/.test(drafts.open)) return "chat.drafts.open is a link";
  return null;
}

// ---------- Ports ----------

/** What drafts need from one chat source's connected account: read-only lookups (its server module's `chat.drafts`). */
export interface ChatPort {
  /**
   * The person's handle on the service, matched by email first, then by exact name. "ambiguous" when more than one
   * could be them: Athena doesn't guess.
   */
  findMember(person: { name: string; email: string | null }): Promise<string | "ambiguous" | null>;
  /** A few of the owner's own recent messages there, as plain text, for their voice. Empty when none can be read. */
  ownMessages(): Promise<string[]>;
}

/** Each chat source's port, by storage key. */
export type ChatPorts = Readonly<Record<string, ChatPort>>;
