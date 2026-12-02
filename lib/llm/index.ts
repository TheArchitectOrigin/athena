/**
 * One client shape for every AI source.
 *
 * `clientFor(ref)` returns an object with Anthropic's `messages.create` and `messages.stream`, taking and returning
 * Anthropic-shaped messages, tools, tool_use / tool_result blocks, images, stop reasons and usage, whatever maker is
 * behind it. So every caller keeps calling `createMessage(clientFor(ref), { model: ref.model, ... })` (lib/ai.ts) and
 * never learns another SDK. The maker's manifest says which API it speaks: "messages" goes through Anthropic's SDK,
 * "chat" through chat completions (lib/llm/openai.ts), "generate" through generateContent (lib/llm/gemini.ts). Where
 * each request goes, its own key or a gateway, is chosen per call (lib/capabilities/ai.server.ts). Web search and web
 * fetch are handed to Claude (lib/llm/web.ts).
 */
import { Anthropic } from "../ai";
import type { ModelRef } from "../model-types";
import { makerOf } from "../capabilities/ai-registry";
import { endpointFor, reachable } from "../capabilities/ai.server";
import { ProviderMessages } from "./client";
import { ProviderUnavailable } from "./errors";
import { geminiAdapter } from "./gemini";
import { openAiAdapter } from "./openai";
import type { Target } from "./shared";

export { ProviderUnavailable };

/** The part of the Anthropic client Athena uses. */
export type ModelClient = Pick<Anthropic, "messages">;

/**
 * A client for this model. `base` is the Claude that runs web lookups for other makers, and a test's stand-in for a
 * "messages" maker (a real Anthropic client there is only a default: the owner's key wins). Fails, when called, with
 * ProviderUnavailable when nothing set up on this deploy reaches the model.
 */
export function clientFor(ref: ModelRef, base?: ModelClient): ModelClient {
  const maker = makerOf(ref.provider);
  if (!maker) throw new ProviderUnavailable(ref.provider);
  if (maker.protocol === "messages") {
    if (base && !(base instanceof Anthropic)) return base;
    return lazyMessages(async () => {
      const e = await endpointFor(ref);
      if (!e.key && !e.base) return base ?? new Anthropic();
      return new Anthropic({ apiKey: e.key ?? null, baseURL: e.base });
    });
  }
  const target: Target = async () => {
    const e = await endpointFor(ref);
    if (!e.base) throw new ProviderUnavailable(ref.provider);
    return { base: e.base.replace(/\/+$/, ""), key: e.key };
  };
  const adapter = maker.protocol === "generate" ? geminiAdapter(target) : openAiAdapter(target, maker.dialect);
  const messages = new ProviderMessages(ref.provider, adapter, () => base ?? new Anthropic());
  return { messages } as unknown as ModelClient;
}

/** Can this deploy reach each maker now (its own key, or a gateway that carries it)? */
export async function providersConfigured(): Promise<Record<string, boolean>> {
  return reachable();
}

/**
 * An Anthropic client made for each call, once its endpoint is known. The last one made lends its key to the log
 * (lib/ai.ts credentialOf), so a gateway refusal is still told apart from a rotated credential.
 */
function lazyMessages(make: () => Promise<Pick<Anthropic, "messages" | "apiKey">>): ModelClient {
  let last: Pick<Anthropic, "messages" | "apiKey"> | null = null;
  const made = () =>
    make().then((c) => {
      last = c;
      return c;
    });
  const messages = {
    create: async (params: Anthropic.MessageCreateParamsNonStreaming) => (await made()).messages.create(params),
    stream: (params: Anthropic.MessageCreateParamsNonStreaming) => new LazyStream(made().then((c) => c.messages.stream(params))),
  };
  return {
    messages,
    get apiKey() {
      return last?.apiKey;
    },
  } as unknown as ModelClient;
}

type SdkStream = ReturnType<Anthropic["messages"]["stream"]>;

/** A stream that starts once its client is made: events, the final message, and abort, as lib/ai.ts streamMessage reads them. */
class LazyStream {
  constructor(private inner: Promise<SdkStream>) {
    // Read by the methods below; a failure here surfaces there, not as an unhandled rejection.
    inner.catch(() => undefined);
  }
  async *[Symbol.asyncIterator](): AsyncGenerator<Anthropic.MessageStreamEvent> {
    for await (const event of await this.inner) yield event;
  }
  async finalMessage(): Promise<Anthropic.Message> {
    return (await this.inner).finalMessage();
  }
  abort(): void {
    void this.inner.then((s) => s.abort()).catch(() => undefined);
  }
}
