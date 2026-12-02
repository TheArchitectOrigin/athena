// Source settings and services, the pure half: which source runs a service, how a value is judged, what the
// manifests may declare, and that a new voice source needs no change outside its own folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSettingValue, choiceProblem, providersOf, resolveService, SERVICE_IDS, servicesView, settingsComplete, type ServiceId } from "./source-settings";
import { CAPABILITY_IDS, defineSource, type SourceManifest } from "./sources/types";
import { SOURCE_MANIFESTS } from "../sources/index";

/** A made-up voice source, declared here and nowhere else: a manifest, as a folder in sources/ would have. */
const madeUp = defineSource({
  id: "example-voice",
  label: "Example Voice",
  tagline: "A voice for tests",
  icon: "mic",
  category: "other",
  order: 25_000,
  regions: "*",
  hosts: ["api.example.com"],
  account: false,
  url: "https://api.example.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["voice.speak", "voice.listen"] }],
  capabilities: { "voice.speak": { model: "Example TTS" }, "voice.listen": { model: "Example STT", live: true } },
  settings: [
    { id: "api_key", kind: "secret", label: "API key" },
    { id: "speed", kind: "number", label: "Speed", min: 0.5, max: 2, default: 1 },
  ],
  scope: "",
  readTools: [],
  recipes: [],
  help: "Made up for a test.",
});

const voices = (ids: string[]) => SOURCE_MANIFESTS.filter((m) => ids.includes(m.id));
const keyed = SOURCE_MANIFESTS.find((m) => m.settings?.some((f) => f.kind === "secret") && providersOf([m], "voice.listen").length)!;
const builtIn = SOURCE_MANIFESTS.find((m) => (m.capabilities as Record<string, { default?: true }>)["voice.listen"]?.default)!;

test("a made-up voice source shows up on Services and can be picked, with nothing changed outside its manifest", () => {
  const all = [...SOURCE_MANIFESTS, madeUp];
  // Not set up: offered, not ready, not running.
  let view = servicesView(all, new Set([builtIn.id]), {});
  for (const id of ["voice.speak", "voice.listen"] as const) assert.ok(view.find((s) => s.id === id)!.sources.some((x) => x.id === madeUp.id && !x.ready), `${id} offers it`);
  assert.equal(view.find((s) => s.id === "voice.listen")!.resolved.use, builtIn.id);
  // Its key saved: picking it is allowed, and then it runs, with the built-in one behind it.
  assert.ok(settingsComplete(madeUp.settings, new Set(["api_key"])));
  assert.equal(choiceProblem(all, "voice.listen", { use: madeUp.id }), null);
  view = servicesView(all, new Set([builtIn.id, madeUp.id]), { "voice.listen": { use: madeUp.id }, "voice.speak": { use: madeUp.id } });
  assert.deepEqual(view.find((s) => s.id === "voice.listen")!.resolved, { use: madeUp.id, backup: builtIn.id, why: "chosen" });
  assert.deepEqual(view.find((s) => s.id === "voice.speak")!.resolved, { use: madeUp.id, backup: null, why: "chosen" });
});

test("the source that runs: the owner's pick when ready, else the default, else the first ready one", () => {
  const ms = voices([keyed.id, builtIn.id]);
  const both = new Set([keyed.id, builtIn.id]);
  assert.deepEqual(resolveService(ms, "voice.listen", both, undefined), { use: builtIn.id, backup: null, why: "default" });
  assert.deepEqual(resolveService(ms, "voice.listen", both, { use: keyed.id }), { use: keyed.id, backup: builtIn.id, why: "chosen" });
  // Backup off: none, as the old "Gemini backup" switch turned off.
  assert.deepEqual(resolveService(ms, "voice.listen", both, { use: keyed.id, backup: null }), { use: keyed.id, backup: null, why: "chosen" });
  // The pick isn't set up (its key removed): the built-in one listens for now.
  assert.deepEqual(resolveService(ms, "voice.listen", new Set([builtIn.id]), { use: keyed.id }), { use: builtIn.id, backup: null, why: "fallback" });
  // Talk needs live listening: the built-in one can't, so nothing.
  assert.equal(resolveService(ms, "voice.listen", new Set([builtIn.id]), undefined, (m) => !!(m.capabilities as Record<string, { live?: true }>)["voice.listen"]?.live).use, null);
  assert.deepEqual(resolveService(ms, "voice.speak", new Set([builtIn.id]), undefined), { use: null, backup: null, why: "none" });
});

test("Place search has a backup with nothing picked: Open-Meteo behind Nominatim, and the other way round", () => {
  const ms = providersOf(SOURCE_MANIFESTS, "geocode");
  const ready = new Set(ms.map((m) => m.id));
  assert.deepEqual(resolveService(ms, "geocode", ready, undefined), { use: "nominatim", backup: "open-meteo", why: "default" });
  assert.deepEqual(resolveService(ms, "geocode", ready, { use: "open-meteo" }), { use: "open-meteo", backup: "nominatim", why: "chosen" });
  assert.deepEqual(resolveService(ms, "geocode", ready, { backup: null }), { use: "nominatim", backup: null, why: "default" });
  // Naming a stop needs a source that can: Open-Meteo can't, so there's no backup for that.
  const reverse = (m: SourceManifest) => !!(m.capabilities as Record<string, { reverse?: true }>).geocode?.reverse;
  assert.deepEqual(resolveService(ms, "geocode", ready, undefined, reverse), { use: "nominatim", backup: null, why: "default" });
});

test("a choice a source can't take is refused", () => {
  assert.match(choiceProblem(SOURCE_MANIFESTS, "voice.shout", {}) ?? "", /isn't a service/);
  assert.match(choiceProblem(SOURCE_MANIFESTS, "voice.speak", { use: builtIn.id }) ?? "", /can't do this/);
  assert.match(choiceProblem(SOURCE_MANIFESTS, "voice.listen", { use: keyed.id, backup: keyed.id }) ?? "", /different source/);
  assert.equal(choiceProblem(SOURCE_MANIFESTS, "voice.listen", { backup: null }), null);
});

test("a setting's value is checked against its field", () => {
  const secret = { id: "k", kind: "secret", label: "API key", shape: { test: /^sk_/, hint: "Keys start sk_" } } as const;
  assert.deepEqual(checkSettingValue(secret, "  sk_abc  "), { ok: "sk_abc" });
  assert.deepEqual(checkSettingValue(secret, "abc"), { problem: "Keys start sk_" });
  assert.ok("problem" in checkSettingValue(secret, "sk_a b"));
  const select = { id: "s", kind: "select", label: "Size", options: [{ value: "a", label: "A" }] } as const;
  assert.deepEqual(checkSettingValue(select, "a"), { ok: "a" });
  assert.ok("problem" in checkSettingValue(select, "b"));
  assert.deepEqual(checkSettingValue({ id: "v", kind: "select", label: "Voice", options: "server" }, "anything"), { ok: "anything" });
  assert.deepEqual(checkSettingValue({ id: "t", kind: "toggle", label: "On" }, false), { ok: false });
  assert.ok("problem" in checkSettingValue({ id: "t", kind: "toggle", label: "On" }, "yes"));
  assert.deepEqual(checkSettingValue({ id: "n", kind: "number", label: "Speed", min: 0.5, max: 2 }, "1.5"), { ok: 1.5 });
  assert.ok("problem" in checkSettingValue({ id: "n", kind: "number", label: "Speed", min: 0.5, max: 2 }, 3));
  assert.ok("problem" in checkSettingValue({ id: "x", kind: "text", label: "Words", max: 5 }, "far too long"));
});

test("every manifest's settings and services make sense", () => {
  for (const id of SERVICE_IDS) assert.ok((CAPABILITY_IDS as readonly string[]).includes(id), `${id} is a capability`);
  for (const m of SOURCE_MANIFESTS as readonly SourceManifest[]) {
    const ids = new Set<string>();
    for (const f of m.settings ?? []) {
      assert.match(f.id, /^[a-z][a-z_]{0,29}$/, `${m.id}: ${f.id} is [a-z_]`);
      assert.ok(!ids.has(f.id), `${m.id}: ${f.id} twice`);
      ids.add(f.id);
      if (f.kind === "select" && f.options !== "server") assert.ok(f.options.length, `${m.id}: ${f.id} has choices`);
      if ("default" in f && f.default !== undefined) assert.ok("ok" in checkSettingValue(f, f.default), `${m.id}: ${f.id}'s default fits it`);
    }
    for (const service of SERVICE_IDS as readonly ServiceId[]) {
      if (!providersOf([m], service).length) continue;
      assert.ok(m.account === false, `${m.id}: a service source has no account in the directory`);
      const meta = (m.capabilities as Record<string, { model?: string; about?: string }>)[service];
      assert.ok(meta?.model || meta?.about, `${m.id}: says which model does ${service}, or what it does`);
    }
  }
  // At most one default per service: the built-in one.
  for (const service of SERVICE_IDS) assert.ok(providersOf(SOURCE_MANIFESTS, service).filter((m) => (m.capabilities as Record<string, { default?: true }>)[service]?.default).length <= 1, `${service}: one default`);
});
