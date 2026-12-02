// The ai capability: a made-up maker (Kestrel, ./ai.test-kit.ts) declared only in this test shows up on AI models,
// needs the owner's agreement, is reachable, and answers a call through its own endpoint, with no change to core.
// The registry's own makers: each says what core needs, and one names the default models.
// Run: npx tsx --test lib/capabilities/ai.test.ts
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { addKestrel, answering, KESTREL_BASE } from "./ai.test-kit";
import { makers, makerOf, makerOfModel } from "./ai-registry";
import { reachable, routeIn, aiStanding } from "./ai.server";
import { abilitiesOf, getCatalogue } from "../model-catalogue";
import { DEFAULT_MODELS, isModelRef, needsConsent, parseRefKey, providerIds, providerName } from "../model-types";
import { clientFor } from "../llm";
import { createMessage, type Anthropic } from "../ai";
import { providerOf, tokenCost } from "../model-prices";
import { forgetGatewayList, SNAPSHOT } from "../../sources/netlify-ai/models";

let remove: () => void = () => undefined;
before(() => {
  remove = addKestrel();
  forgetGatewayList({ ...SNAPSHOT, fetched_at: new Date().toISOString() });
});
after(() => {
  remove();
  forgetGatewayList();
});

const KESTREL = { provider: "kestrel-ai", model: "kestrel-1" };

test("a maker declared only in a test is one: its name, its ids, and the agreement it asks for", () => {
  assert.ok(providerIds().includes("kestrel-ai"));
  assert.equal(providerName("kestrel-ai"), "Kestrel");
  assert.equal(needsConsent("kestrel-ai"), true, "a maker asks for the owner's agreement unless it says it needn't");
  assert.ok(isModelRef(KESTREL));
  assert.deepEqual(parseRefKey("kestrel-ai/kestrel-1"), KESTREL);
  assert.equal(makerOfModel("kestrel-1"), "kestrel-ai", "AI spend knows its ids");
  assert.equal(providerOf("kestrel-1"), "kestrel-ai");
  assert.equal(tokenCost("kestrel-ai", "kestrel-1", { input_tokens: 1_000_000, output_tokens: 1_000_000 }).price, 2.5, "at its own prices");
});

test("Ollama asks for the agreement too: its address can be anyone's server", () => {
  assert.equal(needsConsent("ollama"), true);
  assert.equal(makerOf("ollama")?.ownServer, true, "the agreement speaks of the server, not a company");
});

test("it appears on AI models with its notes, beside the gateway's models", async () => {
  const c = await getCatalogue();
  const k = c.models.find((m) => m.ref.provider === "kestrel-ai" && m.ref.model === "kestrel-1");
  assert.ok(k, "Kestrel 1 is in the catalogue");
  assert.equal(k.name, "Kestrel 1");
  assert.equal(k.blurb, "Quick, and good with tools.");
  assert.deepEqual(k.abilities, { tools: true, vision: true, images: false, web: "handoff" });
  assert.equal(abilitiesOf({ provider: "kestrel-ai", model: "kestrel-paint" }).images, true);
  assert.ok(c.models.some((m) => m.ref.model === "claude-sonnet-5-5"), "the gateway's models are still there");
  // In directory order: after the makers the registry already had.
  const order = [...new Set(c.models.map((m) => m.ref.provider))];
  assert.equal(order[order.length - 1], "kestrel-ai");
});

test("it's reachable through its own endpoint, and a call to it answers in Athena's shape", async () => {
  assert.equal((await reachable())["kestrel-ai"], true);
  assert.equal(routeIn(await aiStanding(), KESTREL)?.via, "kestrel-ai");
  const api = answering("Three things are due this week.");
  try {
    const params: Anthropic.MessageCreateParamsNonStreaming = { model: KESTREL.model, max_tokens: 200, messages: [{ role: "user", content: "What's due?" }] };
    const reply = await createMessage(clientFor(KESTREL) as Anthropic, params, Date.now() + 30_000);
    assert.deepEqual(reply.content, [{ type: "text", text: "Three things are due this week.", citations: null }]);
    assert.equal(api.seen.length, 1);
    assert.equal(api.seen[0].url, `${KESTREL_BASE}/chat/completions`);
    assert.equal(api.seen[0].headers.authorization, "Bearer kestrel-test-key");
    assert.equal(api.seen[0].body.model, "kestrel-1");
    assert.equal(api.seen[0].body.max_completion_tokens, 200, "in its own dialect");
  } finally {
    api.restore();
  }
});

test("every maker in sources/ says what core needs; one names the defaults, and they're its own", () => {
  for (const m of makers()) {
    const maker = makerOf(m.id)!;
    assert.ok(maker.company, `${m.id}: a company name`);
    assert.ok(["messages", "chat", "generate"].includes(maker.protocol), `${m.id}: a protocol`);
    for (const n of maker.models ?? []) assert.ok(n.id && n.name, `${m.id}: each note names its model`);
    for (const id of Object.keys(maker.prices ?? {})) assert.ok(!maker.ids || maker.ids.test(id), `${m.id}: ${id} is priced but not one of its ids`);
  }
  assert.equal(makers().filter((m) => makerOf(m.id)!.defaults).length, 1, "one maker names the defaults");
  for (const ref of [DEFAULT_MODELS.think, DEFAULT_MODELS.everyday, DEFAULT_MODELS.careful]) assert.ok(makerOf(ref.provider)!.models!.some((n) => n.id === ref.model), `${ref.model} has notes`);
});
