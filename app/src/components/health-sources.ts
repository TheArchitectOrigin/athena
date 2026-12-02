/**
 * Settings → Health: which app each figure comes from (sleep, steps,
 * weight, workouts, food and drink, mind), among the ones Athena can read. One app per figure;
 * the server never adds two together, and rewrites the last 30 days' Life
 * log lines when a choice changes (lib/health.ts saveHealthPrefs).
 *
 * The apps, their marks and their notes come from the health sources
 * (lib/capabilities/health.ts): a source's manifest says which figures it
 * sends, so a new health account shows here without a change to this file.
 */

import { h } from "../lib/dom";
import { brandLogo } from "./brand-logo";
import { icons } from "./icons";
import { showToast } from "./toast";
import { HEALTH, loadHealthSources, saveHealthSources, SOURCE_NAMES, type HealthChoice, type HealthSource, type HealthSources } from "../db/health";
import { healthChoices, type HealthSourceInfo } from "../../../lib/capabilities/health";
import "../styles/health.css";

/** Each figure, with its own line under it. A source's note for the figure (lib/capabilities/health.ts) is added to it, or replaces it while that source is picked. */
const ROWS: Array<{ id: HealthChoice; label: string; hint: (choices: HealthSource[]) => string | null }> = [
  { id: "sleep", label: "Sleep", hint: () => "Resting heart rate comes from the same app." },
  { id: "steps", label: "Steps", hint: () => null },
  { id: "weight", label: "Weight", hint: () => "Shows on days you weigh in." },
  { id: "workouts", label: "Workouts", hint: (choices) => (choices.length > 1 ? "Each workout counts once, even if two apps log it." : null) },
  { id: "nutrition", label: "Food and drink", hint: () => null },
  { id: "mind", label: "Mind", hint: () => "Mindful minutes from meditation and breathing." },
];

const infoOf = (key: HealthSource): HealthSourceInfo | undefined => HEALTH.sources.find((s) => s.key === key);

/** The line under a figure: the picked source's own note, or the figure's, then what each other connected app adds. */
function hintFor(row: (typeof ROWS)[number], choices: HealthSource[], current: HealthSource | undefined): string | null {
  const notes = (key: HealthSource) => infoOf(key)?.health.notes?.[row.id];
  const lead = (current ? notes(current)?.chosen : undefined) ?? row.hint(choices);
  const alongside = choices.filter((c) => c !== current).map((c) => notes(c)?.alongside);
  return [lead, ...alongside].filter(Boolean).join(" ") || null;
}

/** "Oura, Whoop or Polar". */
const orList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names.join(""));

/** What to do when nothing connected sends a figure: "Connect Strava or Oura, or set up Apple Health". */
function connectHint(canSend: readonly HealthSource[]): string {
  const sources = canSend.map(infoOf).filter((s): s is HealthSourceInfo => !!s);
  const accounts = sources.filter((s) => s.via === "account").map((s) => s.label);
  const phone = sources.filter((s) => s.via === "phone").map((s) => `set up ${s.label}`);
  const parts = [accounts.length ? `connect ${orList(accounts)}` : null, ...phone].filter((x): x is string => !!x);
  const text = parts.join(accounts.length > 1 ? ", or " : " or ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One app as a choice: its mark and name. */
function option(source: HealthSource, checked: boolean): HTMLButtonElement {
  const logo = infoOf(source)?.mark;
  const mark = logo ? brandLogo(logo, "sm") : h("span", { class: "hsrc__apple", "aria-hidden": "true" }, icons.heart());
  return h("button", { class: "chip hsrc__chip", type: "button", role: "radio", "aria-checked": String(checked), "data-source": source }, mark, SOURCE_NAMES[source] ?? source) as HTMLButtonElement;
}

/** The four choices, saved as they're made. `openSources` leads to connecting an app. */
export function healthSourcesPanel(opts: { openSources: () => void; openIphone: () => void }): { el: HTMLElement; reload: () => Promise<void> } {
  const body = h("div", { class: "card card--flush hsrc", "aria-busy": "true" });
  let state: HealthSources | null = null;

  function paint() {
    if (!state) return;
    body.removeAttribute("aria-busy");
    const s = state;
    body.replaceChildren(
      ...ROWS.map((r) => {
        const { choices, current } = healthChoices(r.id, s);
        let control: HTMLElement;
        if (!choices.length) control = h("span", { class: "hsrc__none" }, connectHint(s.can_send[r.id]));
        else if (choices.length === 1) control = h("span", { class: "hsrc__only" }, option(choices[0], true));
        else {
          control = h("span", { class: "chip-row chip-row--wrap hsrc__choices", role: "radiogroup", "aria-label": r.label }, ...choices.map((c) => option(c, c === current)));
          control.addEventListener("click", (e) => {
            const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-source]");
            if (!b || b.getAttribute("aria-checked") === "true") return;
            void choose(r.id, b.dataset.source as HealthSource);
          });
        }
        const hint = choices.length ? hintFor(r, choices, current) : null;
        return h("div", { class: "hsrc__row" }, h("div", { class: "hsrc__label" }, h("span", { class: "hsrc__name" }, r.label), hint ? h("span", { class: "hsrc__hint" }, hint) : null), control);
      })
    );
    if (s.connected.length < 2) {
      const connect = h("button", { class: "acct-link", type: "button" }, "Connect an app");
      connect.addEventListener("click", opts.openSources);
      const phone = h("button", { class: "acct-link", type: "button" }, "Set up Apple Health");
      phone.addEventListener("click", opts.openIphone);
      body.append(h("p", { class: "hsrc__foot" }, "Add another app to choose between them. ", s.connected.some((k) => infoOf(k)?.via === "phone") ? connect : phone));
    }
  }

  async function choose(id: HealthChoice, source: HealthSource) {
    if (!state) return;
    const before = state;
    state = { ...state, prefs: { ...state.prefs, [id]: source } };
    paint();
    try {
      state = await saveHealthSources({ [id]: source });
      paint();
      showToast(`${ROWS.find((r) => r.id === id)!.label} now comes from ${SOURCE_NAMES[source] ?? source}`, { icon: "check" });
    } catch (error) {
      state = before;
      paint();
      showToast(error instanceof Error ? error.message : "Couldn't save that", { icon: "wifiOff", timeoutMs: 4000 });
    }
  }

  async function reload() {
    try {
      state = await loadHealthSources();
      paint();
    } catch {
      body.removeAttribute("aria-busy");
      body.replaceChildren(h("p", { class: "hsrc__none hsrc__error" }, "Couldn't reach Athena. Try again when you're online."));
    }
  }
  void reload();
  return { el: body, reload };
}
