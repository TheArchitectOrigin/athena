/**
 * Settings → Services, #/settings/services: which source does each job Athena hands out (listening, speaking, maps,
 * place search, web search, exchange rates), and
 * which takes over when it fails. Each row says what really runs and why, like AI models; Change opens a short list of
 * the sources that can do it. Below, every source that offers a service, with how it stands, opens its own page
 * (components/source-settings.ts).
 *
 * The sources come from their manifests (lib/source-settings.ts providersOf): a new source that provides a service
 * shows up here with no change to this file.
 */
import "../styles/models.css";
import "../styles/services.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { brandLogo } from "./brand-logo";
import { openSheet, type SheetHandle } from "./sheet";
import { trail, statusLine, errorText } from "../lib/connectors-ui";
import { chooseService, fetchServices, type ServiceState } from "../db/source-settings";
import { manifestFor, servicesWords } from "./source-settings";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import { providersOf, SERVICES, serviceMeta, type ServiceId } from "../../../lib/source-settings";
import type { SourceManifest } from "../../../lib/sources/types";

/**
 * What each service's rows and picker say. `backup` null: no backup row. `hint` heads the picker; the backup words
 * take the name of the source in use.
 */
const WORDS: Record<
  ServiceId,
  { use: string; verb: string; none: string; hint: string; backup: null | { label: string; on: (use: string) => string; off: (use: string) => string; hint: (use: string) => string } }
> = {
  "voice.listen": {
    use: "Listens with",
    verb: "listens",
    none: "Dictation and Talk need one",
    hint: "Talk needs one that listens as you speak. Dictation works with any.",
    backup: {
      label: "If it can't",
      on: (use) => `Takes over when ${use} can't write something down`,
      off: (use) => `If ${use} can't, your audio stays with it and Athena says so`,
      hint: (use) => `Takes over a recording ${use} can't write down. Your audio goes to it only then.`,
    },
  },
  "voice.speak": { use: "Speaks with", verb: "speaks", none: "Talk needs one to speak with", hint: "Athena's replies in Talk are spoken with this.", backup: null },
  "map.tiles": {
    use: "Draws with",
    verb: "draws your maps",
    none: "Day maps need one, with a free key",
    hint: "Each needs its own free key. It's asked for squares of map by number, never the names or addresses of your places.",
    backup: {
      label: "If it can't",
      on: (use) => `Takes over when ${use} refuses its key`,
      off: (use) => `If ${use} refuses its key, maps pause until you fix it`,
      hint: (use) => `Draws your maps when ${use} refuses its key.`,
    },
  },
  geocode: {
    use: "Searches with",
    verb: "searches for places",
    none: "Places and the weather need one",
    hint: "Naming the places you stop needs one that can. The others find addresses and towns.",
    backup: {
      label: "If it can't",
      on: (use) => `Takes over when ${use} is busy`,
      off: (use) => `If ${use} is busy, Athena asks again later`,
      hint: (use) => `Finds the address or town when ${use} is busy.`,
    },
  },
  "search.web": { use: "Searches with", verb: "searches the web", none: "Ask can't look things up online without one", hint: "Ask uses this when a question needs the web.", backup: null },
  fx: { use: "Rates from", verb: "gives the rates", none: "AI spend shows dollars without one", hint: "AI spend is priced in dollars. These rates show it in your currency.", backup: null },
};

const nameOf = (id: string | null): string => (id ? (manifestFor(id)?.label ?? id) : "Nothing");

/** A source's line in a list: its model or what it does, and for listening whether Talk can use it. */
export function abilityWords(m: SourceManifest, service: ServiceId): string {
  const meta = serviceMeta(m, service);
  const how = service === "voice.listen" ? (meta.live ? "Works in Talk and dictation" : "Dictation only, not Talk") : null;
  return [meta.model ?? meta.about, how].filter(Boolean).join(". ");
}

/** Why this one runs, in a few words. */
function whyWords(s: ServiceState): string {
  const r = s.resolved;
  if (r.why === "chosen") return "You picked it";
  const m = r.use ? manifestFor(r.use) : undefined;
  if (m && serviceMeta(m, s.id).default) return "Built in";
  return r.why === "fallback" ? "For now" : "The only one set up";
}

export function servicesSection(opts: { open: (sourceId: string) => void; page?: boolean }): { el: HTMLElement; destroy: () => void } {
  const live = h("p", { class: "visually-hidden", role: "status", "aria-live": "polite" });
  const body = h("div", { class: "settings__body ms-body svc-body", "aria-busy": "true" }, h("div", { class: "ms-loading" }, h("span", { class: "ms-loading__bar" }), h("span", { class: "ms-loading__bar" }), h("span", { class: "ms-loading__bar" })));
  const el = h(
    "section",
    { class: "settings__section settings__section--services", "aria-labelledby": "settings-services" },
    h("div", { class: "src-head" }, h(opts.page ? "h1" : "h2", { class: "settings__heading", id: "settings-services" }, icons.headphones(), "Services")),
    h("p", { class: "settings__lede" }, "Which service does each job for Athena. Each one's page says what it sends and where."),
    body,
    live
  );
  let alive = true;
  let state: ServiceState[] = [];
  let sheet: SheetHandle | null = null;
  let justSaved: string | null = null;

  const say = (text: string) => {
    live.textContent = "";
    window.setTimeout(() => (live.textContent = text), 400);
  };

  // ---------- the picker ----------
  function pick(s: ServiceState, which: "use" | "backup", from: HTMLElement) {
    const info = SERVICES.find((x) => x.id === s.id)!;
    const offered = providersOf(SOURCE_MANIFESTS, s.id).filter((m) => s.sources.some((x) => x.id === m.id));
    const current = which === "use" ? s.resolved.use : s.resolved.backup;
    const list = h("div", { class: "card card--flush list svc-pick", role: "radiogroup", "aria-label": which === "use" ? `${info.label}: ${WORDS[s.id].use}` : `${info.label}: backup` });

    const choose = async (value: string | null, b: HTMLElement) => {
      if (value === current) return sheet?.close();
      b.setAttribute("aria-busy", "true");
      try {
        state = await chooseService(s.id, which === "use" ? { use: value ?? undefined } : { backup: value });
        justSaved = `${s.id}:${which}`;
        sheet?.close();
        paint();
        say(which === "use" ? `${nameOf(value)} ${WORDS[s.id].verb} now.` : value ? `${nameOf(value)} is the backup now.` : "No backup now.");
        body.querySelector<HTMLElement>(`[data-svc-row="${s.id}:${which}"]`)?.focus({ preventScroll: true });
      } catch (err) {
        b.removeAttribute("aria-busy");
        say(`That didn't save. ${errorText(err, "Try again.")}`);
      }
    };

    const option = (value: string | null, mark: HTMLElement, title: string, meta: string, ready: boolean) => {
      const checked = value === current;
      const b = h(
        "button",
        { class: `row svc-option${ready ? "" : " is-unready"}`, type: "button", role: "radio", "aria-checked": String(checked), "data-source": value ?? "none" },
        mark,
        h("span", { class: "row__body" }, h("span", { class: "row__title" }, title), h("span", { class: "row__meta" }, meta)),
        ready ? h("span", { class: "svc-option__check", "aria-hidden": "true" }, checked ? icons.check() : null) : h("span", { class: "svc-option__setup" }, "Set up")
      );
      b.addEventListener("click", () => {
        if (!ready && value) {
          sheet?.close();
          return opts.open(value);
        }
        void choose(value, b);
      });
      return b;
    };

    if (which === "backup")
      list.append(option(null, h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons.minus()), "No backup", WORDS[s.id].backup?.off(nameOf(s.resolved.use)) ?? "", true));
    for (const m of offered) {
      if (which === "backup" && m.id === s.resolved.use) continue;
      const ready = s.sources.find((x) => x.id === m.id)?.ready ?? false;
      list.append(option(m.id, brandLogo(m.id, "md"), m.label, ready ? abilityWords(m, s.id) : `${abilityWords(m, s.id)}. Not set up yet`, ready));
    }
    const hint = which === "use" ? WORDS[s.id].hint : (WORDS[s.id].backup?.hint(nameOf(s.resolved.use)) ?? "");
    sheet = openSheet({ label: `${info.label}: ${which === "use" ? "choose" : "backup"}`, title: which === "use" ? info.label : `${info.label} backup`, body: h("div", { class: "svc-sheet" }, h("p", { class: "form__hint svc-sheet__hint" }, hint), list), onClose: () => from.focus({ preventScroll: true }) });
  }

  // ---------- the rows ----------
  function useRow(s: ServiceState): HTMLElement {
    const info = SERVICES.find((x) => x.id === s.id)!;
    const r = s.resolved;
    const m = r.use ? manifestFor(r.use) : undefined;
    const picked = s.choice.use ? manifestFor(s.choice.use) : undefined;
    const warn =
      r.why === "fallback" && picked
        ? `${picked.label} isn't set up, so ${nameOf(r.use)} ${WORDS[s.id].verb} for now.`
        : r.why === "none"
          ? s.sources.length
            ? `Set up ${s.sources.map((x) => nameOf(x.id)).join(" or ")} first.`
            : "Nothing on this site can do this yet."
          : null;
    const id = `svc-${s.id.replace(".", "-")}`;
    const b = h(
      "button",
      { class: `row ms-row svc-row${r.use ? "" : " is-off"}${justSaved === `${s.id}:use` ? " is-saved" : ""}`, type: "button", "data-svc-row": `${s.id}:use`, "aria-labelledby": `${id}-t ${id}-v`, "aria-describedby": `${m ? `${id}-w ` : ""}${id}-d${warn ? ` ${id}-x` : ""}`, "aria-haspopup": "dialog" },
      m ? brandLogo(m.id, "sm") : h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons[info.icon]()),
      h(
        "span",
        { class: "row__body ms-row__body" },
        h("span", { class: "row__title ms-row__title", id: `${id}-t` }, WORDS[s.id].use),
        h("span", { class: "ms-row__now" }, h("span", { class: "ms-row__model", id: `${id}-v` }, m?.label ?? "Not set up"), m ? h("span", { class: "ms-row__why", id: `${id}-w` }, whyWords(s)) : null),
        h("span", { class: "ms-row__detail", id: `${id}-d` }, m ? abilityWords(m, s.id) : WORDS[s.id].none),
        warn ? h("span", { class: "ms-row__warn", id: `${id}-x` }, icons.maybe(), h("span", {}, warn)) : null
      ),
      h("span", { class: "row__trail" }, h("span", { class: "ms-row__change", "aria-hidden": "true" }, "Change"), h("span", { class: "row__chevron", "aria-hidden": "true" }, icons.chevronRight()))
    );
    b.addEventListener("click", () => pick(s, "use", b));
    return b;
  }

  function backupRow(s: ServiceState): HTMLElement | null {
    const words = WORDS[s.id].backup;
    // A backup needs a second source that's set up.
    if (!words || !s.resolved.use || s.sources.filter((x) => x.ready).length < 2) return null;
    const r = s.resolved;
    const m = r.backup ? manifestFor(r.backup) : undefined;
    const id = `svc-${s.id.replace(".", "-")}-b`;
    const b = h(
      "button",
      { class: `row ms-row svc-row${m ? "" : " is-off"}${justSaved === `${s.id}:backup` ? " is-saved" : ""}`, type: "button", "data-svc-row": `${s.id}:backup`, "aria-labelledby": `${id}-t ${id}-v`, "aria-describedby": `${id}-d`, "aria-haspopup": "dialog" },
      m ? brandLogo(m.id, "sm") : h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons.minus()),
      h(
        "span",
        { class: "row__body ms-row__body" },
        h("span", { class: "row__title ms-row__title", id: `${id}-t` }, words.label),
        h("span", { class: "ms-row__now" }, h("span", { class: "ms-row__model", id: `${id}-v` }, m?.label ?? "No backup")),
        h("span", { class: "ms-row__detail", id: `${id}-d` }, m ? words.on(nameOf(r.use)) : words.off(nameOf(r.use)))
      ),
      h("span", { class: "row__trail" }, h("span", { class: "ms-row__change", "aria-hidden": "true" }, "Change"), h("span", { class: "row__chevron", "aria-hidden": "true" }, icons.chevronRight()))
    );
    b.addEventListener("click", () => pick(s, "backup", b));
    return b;
  }

  /** Every source that offers a service, with how it stands. */
  function sourcesList(): HTMLElement {
    const ids = [...new Set(state.flatMap((s) => s.sources.map((x) => x.id)))];
    const ms = ids.map(manifestFor).filter((m): m is SourceManifest => !!m).sort((a, b) => a.order - b.order);
    return h(
      "div",
      { class: "card card--flush list" },
      ...ms.map((m) => {
        const all = state.flatMap((s) => s.sources.filter((x) => x.id === m.id));
        const ready = all.some((x) => x.ready);
        const refused = all.some((x) => x.problem === "bad_key");
        const b = h(
          "button",
          { class: "row svc-source", type: "button", "data-source": m.id },
          brandLogo(m.id, "md"),
          h("span", { class: "row__body" }, h("span", { class: "row__title" }, m.label), h("span", { class: "row__meta" }, servicesWords(m))),
          trail(refused ? statusLine("warn", "Key refused", "conn-status--compact") : ready ? null : statusLine("muted", "Not set up", "conn-status--compact"))
        );
        b.addEventListener("click", () => opts.open(m.id));
        return b;
      })
    );
  }

  function groupOf(label: string, id: string, ...children: Array<HTMLElement | null>): HTMLElement {
    return h("section", { class: "group ms-group", "aria-label": label }, h("div", { class: "group__head" }, h(opts.page ? "h2" : "h3", { class: "group__label", id }, label)), ...children);
  }

  function paint() {
    if (!alive) return;
    body.removeAttribute("aria-busy");
    body.replaceChildren(
      ...SERVICES.map((info) => {
        const s = state.find((x) => x.id === info.id);
        if (!s) return null;
        return groupOf(info.label, `svc-g-${info.id.replace(".", "-")}`, h("p", { class: "svc-group__lede" }, info.detail), h("div", { class: "card card--flush list" }, useRow(s), backupRow(s)));
      }).filter((x): x is HTMLElement => !!x),
      groupOf("Where it comes from", "svc-g-sources", sourcesList()),
      h("p", { class: "ms-foot" }, "The model that answers you is set in AI models.")
    );
    justSaved = null;
  }

  async function load() {
    try {
      state = await fetchServices();
      paint();
    } catch (err) {
      if (!alive) return;
      const again = h("button", { class: "btn btn--soft", type: "button" }, "Try again");
      again.addEventListener("click", () => {
        body.setAttribute("aria-busy", "true");
        void load();
      });
      body.removeAttribute("aria-busy");
      body.replaceChildren(h("div", { class: "empty ms-error" }, h("p", { class: "empty__title" }, "Services didn't load"), h("p", { class: "empty__sub" }, navigator.onLine ? errorText(err, "Try again in a moment.") : "They need a connection. Check you're online and try again."), again));
    }
  }

  void load();
  return {
    el,
    destroy: () => {
      alive = false;
      sheet?.close();
    },
  };
}
