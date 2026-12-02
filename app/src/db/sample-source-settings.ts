/**
 * Sample mode's source settings and services (db/source-settings.ts): a made-up ElevenLabs account with an invented
 * voice, Netlify AI Gateway as listening's backup, and a made-up map key, kept in memory so choices can be tried.
 */
import { servicesView, settingsComplete, type ServiceChoice, type ServiceChoices, type ServiceId, type SettingValue } from "../../../lib/source-settings";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import type { ServiceState, SettingOption, SourceSettingsState } from "./source-settings";


/** Made-up voices for sample mode: invented names, no samples to play. */
const SAMPLE_VOICES: SettingOption[] = [
  { value: "sampleVoice0001", label: "Juniper", detail: "British · Calm · Conversational", group: "ElevenLabs voices", preview: null },
  { value: "sampleVoice0002", label: "Marlow", detail: "British · Warm · Narration", group: "ElevenLabs voices", preview: null },
  { value: "sampleVoice0003", label: "Tamsin", detail: "Irish · Bright · Conversational", group: "ElevenLabs voices", preview: null },
  { value: "sampleVoice0004", label: "Rowan", detail: "American · Deep · Narration", group: "ElevenLabs voices", preview: null },
  { value: "sampleVoice0005", label: "My studio voice", detail: "Your voice", group: "Your voices", preview: null },
];

export const sample = (() => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  // Keyed by source id; a source with nothing saved has no entry.
  const saved = new Map<string, { values: Record<string, SettingValue | null>; secrets: Record<string, boolean>; state: SourceSettingsState["state"] }>([
    ["elevenlabs", { values: { voice: "sampleVoice0001" }, secrets: { api_key: true }, state: { labels: { voice: "Juniper" }, connected_at: daysAgo(41), checked_at: daysAgo(1) } }],
    // The first source that draws maps, set up with a made-up key.
    ...SOURCE_MANIFESTS.filter((m) => m.connections.some((c) => (c.provides as readonly string[]).includes("map.tiles")))
      .slice(0, 1)
      .map((m) => [m.id, { values: {}, secrets: { api_key: true }, state: { connected_at: daysAgo(63), checked_at: daysAgo(63) } }] as const),
  ]);
  let choices: ServiceChoices = { "voice.speak": { use: "elevenlabs" }, "voice.listen": { use: "elevenlabs" } };
  const manifest = (id: string) => SOURCE_MANIFESTS.find((m) => m.id === id);
  /** Ready once everything its manifest needs is saved, as on a server. */
  const ready = (id: string) => {
    const s = saved.get(id);
    const set = new Set(Object.entries({ ...s?.values, ...s?.secrets }).filter(([, v]) => v !== null && v !== false && v !== "").map(([k]) => k));
    return settingsComplete(manifest(id)?.settings, set);
  };
  const view = (id: string, fresh: boolean): SourceSettingsState => {
    const s = saved.get(id);
    return {
      id,
      values: s?.values ?? {},
      secrets: s?.secrets ?? Object.fromEntries((manifest(id)?.settings ?? []).filter((f) => f.kind === "secret").map((f) => [f.id, false])),
      state: s?.state ?? {},
      ready: ready(id),
      setup: { encryption: true },
      ...(fresh && id === "elevenlabs" && ready(id) ? { live: { usage: { tier: "creator", used: 41_250, limit: 100_000, resets_at: new Date(Date.now() + 12 * 86_400_000).toISOString() } } } : {}),
    };
  };
  const later = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 250));

  return {
    settings: (id: string, fresh: boolean) => later(view(id, fresh)),
    async save(id: string, change: { values?: Record<string, SettingValue | null>; secrets?: Record<string, string | null> }) {
      const s = saved.get(id) ?? { values: {}, secrets: {}, state: {} };
      for (const [k, v] of Object.entries(change.secrets ?? {})) s.secrets[k] = v !== null;
      for (const [k, v] of Object.entries(change.values ?? {})) s.values[k] = v;
      if (id === "elevenlabs") {
        const voice = SAMPLE_VOICES.find((v) => v.value === s.values.voice) ?? SAMPLE_VOICES[0];
        s.values.voice = voice.value;
        s.state = { ...s.state, labels: { voice: voice.label }, checked_at: new Date().toISOString(), ...(change.secrets?.api_key ? { connected_at: new Date().toISOString() } : {}) };
      }
      saved.set(id, s);
      return later(view(id, false));
    },
    async forget(id: string) {
      saved.delete(id);
      return later(view(id, false));
    },
    options: (id: string, _field: string) => later({ options: id === "elevenlabs" ? SAMPLE_VOICES : [], selected: (saved.get(id)?.values.voice as string | undefined) ?? null }),
    services(): Promise<ServiceState[]> {
      return later(servicesView(SOURCE_MANIFESTS, new Set(SOURCE_MANIFESTS.map((m) => m.id).filter(ready)), choices));
    },
    choose(service: ServiceId, choice: ServiceChoice) {
      choices = { ...choices, [service]: { ...choices[service], ...choice } };
      return this.services();
    },
  };
})();
