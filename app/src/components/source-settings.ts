/**
 * A source's page in Settings → Services (#/settings/services/<id>): what it does, and the settings its manifest asks
 * for, drawn here with Athena's own controls (lib/sources/types.ts SourceSetting). A source that wants more draws its
 * own page instead (sources/<id>/panel.ts, listed in sources/panels.ts), and is handed the same helpers.
 *
 * Secrets go to the server once and never come back (db/source-settings.ts): the form only knows whether each is set.
 */
import "../styles/services.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { brandLogo } from "./brand-logo";
import { showToast } from "./toast";
import { confirmDialog } from "./confirm";
import { errorText, statusLine } from "../lib/connectors-ui";
import { relativeTime } from "../lib/format";
import { chooseService, fetchServices, fetchSourceSettings, forgetSourceSettings, saveSourceSettings, SettingsApiError, type ServiceState, type SourceSettingsState } from "../db/source-settings";
import { SOURCE_MANIFESTS } from "#sources/index";
import { SOURCE_PANELS } from "#sources/panels";
import { checkSettingValue, isRequired, providersOf, SERVICES, serviceMeta, type ServiceId, type SettingValue } from "#lib/source-settings";
import type { SourceManifest, SourceSetting } from "#lib/sources/types";
import { gatewaysFor } from "#lib/capabilities/ai-registry";

/** What a source's own page is given. */
export interface SourcePanelContext {
  manifest: SourceManifest;
  /** Its settings changed (saved, forgotten): Services repaints. */
  changed: (s: SourceSettingsState) => void;
  /** Back to Services. */
  back: () => void;
  /** A phone page of its own: the name is the page's h1. */
  page?: boolean;
}

/** A source's own page (sources/<id>/panel.ts default export). */
export type SourcePanel = (ctx: SourcePanelContext) => { el: HTMLElement; destroy: () => void };

export const manifestFor = (id: string): SourceManifest | undefined => SOURCE_MANIFESTS.find((m) => m.id === id);

/** The services a source offers, in Services' order. */
export const servicesOf = (m: SourceManifest) => SERVICES.filter((s) => providersOf([m], s.id).length);

/** "Speaking and listening". */
export function servicesWords(m: SourceManifest): string {
  const names = servicesOf(m).map((s) => s.label.toLowerCase());
  const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- small builders, shared with sources' own pages ----------

export const group = (label: string | null, ...children: Array<HTMLElement | null>) =>
  h("section", { class: "group" }, label ? h("h3", { class: "group__label" }, label) : null, ...children);

export const fact = (label: string, value: string | HTMLElement) => h("div", { class: "prop prop--fact" }, h("span", { class: "prop__label" }, label), h("span", { class: "prop__value" }, value));

/** The top of a source's page: its mark, name, a line, and how it stands. */
export function sourceHero(m: SourceManifest, sub: string, status: HTMLElement | null, page = false): HTMLElement {
  return h("header", { class: "profile__hero conn-hero" }, brandLogo(m.id, "lg"), h(page ? "h1" : "h2", { class: "page-title profile__name" }, m.label), h("p", { class: "profile__sub" }, sub), status);
}

/** How a source stands, in a word. */
export function sourceStatus(m: SourceManifest, s: SourceSettingsState): HTMLElement {
  if (s.state.problem === "bad_key") return statusLine("warn", "Key refused");
  // Nothing it needs is missing, yet it isn't ready: this site can't reach it (no AI Gateway).
  // An AI maker a gateway carries runs through it until the owner adds a key: nothing to set up, a key to add.
  if (!s.ready && m.capabilities.ai?.maker && gatewaysFor(m.id).length) return statusLine("muted", "No key added");
  if (!s.ready) return statusLine("muted", (m.settings ?? []).some(isRequired) ? "Not set up" : "Not on this site");
  return statusLine("good", m.settings?.some((f) => f.kind === "secret") ? "Connected" : "Ready");
}

/** Without CONNECTOR_ENCRYPTION_KEY the server can't keep a secret: say how to fix it. */
export function encryptionCallout(s: SourceSettingsState, m: SourceManifest): HTMLElement | null {
  if (s.setup.encryption || !m.settings?.some((f) => f.kind === "secret")) return null;
  return h(
    "div",
    { class: "conn-callout conn-callout--warn" },
    h("span", { class: "conn-callout__icon" }, icons.bell()),
    h("div", { class: "conn-callout__body" }, h("p", { class: "conn-callout__title" }, "Finish setting up"), h("p", { class: "conn-callout__sub" }, "Athena's server needs CONNECTOR_ENCRYPTION_KEY before it can keep a key. The README's Connectors section has the command."))
  );
}

/** What it does for Athena: each service with its model, and whether it's the one in use. */
export function doesGroup(m: SourceManifest, services: ServiceState[] | null): HTMLElement | null {
  const offered = servicesOf(m);
  if (!offered.length) return null;
  const role = (id: ServiceId): string | null => {
    const r = services?.find((x) => x.id === id)?.resolved;
    if (!r) return null;
    return r.use === m.id ? "In use" : r.backup === m.id ? "Backup" : "Not in use";
  };
  return group(
    "What it does",
    h(
      "div",
      { class: "card card--flush list" },
      ...offered.map((s) => {
        const meta = serviceMeta(m, s.id);
        const r = role(s.id);
        const how = s.id === "voice.listen" ? (meta.live ? "Works in Talk and dictation" : "Dictation only, not Talk") : null;
        return h(
          "div",
          { class: "row svc-does" },
          h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons[s.icon]()),
          h("span", { class: "row__body" }, h("span", { class: "row__title" }, s.label), h("span", { class: "row__meta" }, [meta.model ?? meta.about, how].filter(Boolean).join(". "))),
          r ? h("span", { class: `svc-role${r === "Not in use" ? " is-idle" : ""}` }, r) : null
        );
      })
    )
  );
}

/** "speaking and listening": a list of service names in a sentence. */
const listWords = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? ""));

/**
 * Just set up, and another source still does a job this one offers: offer it in one tap ("Use ElevenLabs for
 * listening?") rather than leaving the old one in use without a word. Null when it already does everything it can.
 * `chosen` gets Services' new state once it's taken.
 */
export function serviceOffer(m: SourceManifest, services: ServiceState[] | null, chosen: (next: ServiceState[]) => void): HTMLElement | null {
  const open = (services ?? []).filter((s) => s.resolved.use && s.resolved.use !== m.id && s.sources.some((x) => x.id === m.id && x.ready));
  if (!open.length) return null;
  const names = listWords(open.map((s) => {
    const info: { label: string; task?: string } = SERVICES.find((x) => x.id === s.id)!;
    return info.task ?? info.label.toLowerCase();
  }));
  const others = [...new Set(open.map((s) => manifestFor(s.resolved.use!)?.label ?? s.resolved.use!))];
  const use = h("button", { class: "btn btn--primary btn--sm", type: "button" }, `Use ${m.label}`) as HTMLButtonElement;
  const later = h("button", { class: "btn btn--ghost btn--sm", type: "button" }, "Not now");
  const el = h(
    "div",
    { class: "conn-callout svc-offer", role: "group", "aria-labelledby": `svc-offer-${m.id}` },
    h("span", { class: "conn-callout__icon" }, icons.sparkle()),
    h(
      "div",
      { class: "conn-callout__body" },
      h("p", { class: "conn-callout__title", id: `svc-offer-${m.id}` }, `Use ${m.label} for ${names}?`),
      h("p", { class: "conn-callout__sub" }, `${listWords(others)} ${others.length > 1 ? "do" : "does"} this now. You can change it in Services.`)
    ),
    h("div", { class: "svc-offer__actions" }, use, later)
  );
  later.addEventListener("click", () => el.remove());
  use.addEventListener("click", async () => {
    use.disabled = true;
    use.setAttribute("aria-busy", "true");
    try {
      let next: ServiceState[] = services ?? [];
      for (const s of open) next = await chooseService(s.id, { use: m.id });
      el.remove();
      showToast(`${m.label} is in use for ${names}`, { icon: "check" });
      chosen(next);
    } catch (err) {
      use.disabled = false;
      use.removeAttribute("aria-busy");
      showToast(errorText(err, "That didn't save. Try again."), { icon: "close" });
    }
  });
  return el;
}

/** Where its data goes, from the manifest's own words. */
export const privacyFoot = (m: SourceManifest, extra?: string): HTMLElement => h("p", { class: "conn-foot" }, icons.shield(), [m.help, extra].filter(Boolean).join(" "));

// ---------- the form ----------

let seq = 0;

/**
 * The settings a manifest asks for, as one form. A secret that's set shows as set, with Replace; the rest show their
 * value. Save checks everything here first, then the source checks it (a key against its service).
 */
export function settingsForm(m: SourceManifest, s: SourceSettingsState, done: (next: SourceSettingsState) => void, opts: { only?: string[]; /** A first set-up: one full-width button, always on, named for what it does. */ submit?: string; /** Ask for every secret again, set or not (replacing a key). */ fresh?: boolean } = {}): HTMLFormElement {
  const fields = (m.settings ?? []).filter((f) => !opts.only || opts.only.includes(f.id));
  const id = `ss${++seq}`;
  const read = new Map<string, () => unknown>();
  const error = h("p", { class: "form__error", role: "alert" });
  const submit = h("button", { class: `btn btn--primary${opts.submit ? " btn--block" : ""}`, type: "submit", disabled: !opts.submit }, opts.submit ?? "Save") as HTMLButtonElement;
  const dirty = () => {
    if (!opts.submit) submit.disabled = !fields.some((f) => changed(f));
  };
  const initial = (f: SourceSetting): unknown => (f.kind === "secret" ? "" : (s.values[f.id] ?? (f.kind === "toggle" ? false : "")));
  const changed = (f: SourceSetting): boolean => {
    const v = read.get(f.id)?.();
    if (f.kind === "secret") return typeof v === "string" && !!v.trim();
    return String(v ?? "") !== String(initial(f) ?? "");
  };

  function control(f: SourceSetting): HTMLElement {
    const fid = `${id}-${f.id}`;
    switch (f.kind) {
      case "secret": {
        const input = h("input", { class: "prop__input", id: fid, type: "password", placeholder: f.placeholder ?? "Paste it here", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" }) as HTMLInputElement;
        read.set(f.id, () => input.value);
        input.addEventListener("input", dirty);
        if (!s.secrets[f.id] || opts.fresh) return input;
        // Set: say so, and only take a new one when asked.
        input.hidden = true;
        const replace = h("button", { class: "btn btn--ghost btn--sm", type: "button" }, "Replace");
        const shown = h("span", { class: "ss-secret" }, icons.check(), "Saved");
        replace.addEventListener("click", () => {
          shown.remove();
          replace.remove();
          input.hidden = false;
          input.focus();
        });
        return h("span", { class: "prop__control" }, shown, input, replace);
      }
      case "select": {
        const options = f.options === "server" ? [] : f.options;
        const current = String(s.values[f.id] ?? "");
        const label = s.state.labels?.[f.id];
        const sel = h(
          "select",
          { class: "prop__input prop__select", id: fid },
          ...(current && !options.some((o) => o.value === current) ? [h("option", { value: current }, label ?? current)] : []),
          ...(!current ? [h("option", { value: "" }, "Choose…")] : []),
          ...options.map((o) => h("option", { value: o.value, selected: o.value === current }, o.label))
        ) as HTMLSelectElement;
        read.set(f.id, () => sel.value);
        sel.addEventListener("change", dirty);
        return sel;
      }
      case "toggle": {
        const sw = h("input", { type: "checkbox", role: "switch", class: "switch", id: fid }) as HTMLInputElement;
        sw.checked = s.values[f.id] === true;
        read.set(f.id, () => sw.checked);
        sw.addEventListener("change", dirty);
        return sw;
      }
      case "text": {
        const input = h("input", { class: "prop__input", id: fid, type: "text", placeholder: f.placeholder ?? "", maxlength: String(f.max ?? 200), autocomplete: "off" }) as HTMLInputElement;
        input.value = String(s.values[f.id] ?? "");
        read.set(f.id, () => input.value);
        input.addEventListener("input", dirty);
        return input;
      }
      case "number": {
        const input = h("input", { class: "prop__input ss-number", id: fid, type: "number", inputmode: "decimal", min: f.min, max: f.max, step: f.step ?? "any" }) as HTMLInputElement;
        input.value = s.values[f.id] === null || s.values[f.id] === undefined ? "" : String(s.values[f.id]);
        read.set(f.id, () => input.value);
        input.addEventListener("input", dirty);
        return f.unit ? h("span", { class: "prop__control" }, input, h("span", { class: "ss-unit" }, f.unit)) : input;
      }
    }
  }

  const rows = fields.map((f) => {
    const c = control(f);
    const help = f.help ? h("span", { class: "ss-help", id: `${id}-${f.id}-help` }, f.help) : null;
    const input = c.matches("input, select, textarea") ? c : c.querySelector("input, select, textarea");
    if (help) input?.setAttribute("aria-describedby", help.id);
    return h("div", { class: `prop ss-prop${f.kind === "toggle" ? " ss-prop--toggle" : ""}` }, h("label", { class: "prop__label", for: `${id}-${f.id}` }, f.label), h("span", { class: "ss-field" }, c, help));
  });

  const form = h("form", { class: "ss-form", novalidate: true }, h("div", { class: "card card--flush fields" }, ...rows), error, opts.submit ? submit : h("div", { class: "ss-actions" }, submit)) as HTMLFormElement;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.textContent = "";
    const values: Record<string, SettingValue | null> = {};
    const secrets: Record<string, string> = {};
    for (const f of fields) {
      if (!changed(f)) continue;
      const raw = read.get(f.id)!();
      // An emptied optional value is cleared, not refused.
      if (f.kind !== "secret" && f.kind !== "toggle" && String(raw ?? "").trim() === "" && !isRequired(f)) {
        values[f.id] = null;
        continue;
      }
      const r = checkSettingValue(f, raw);
      if ("problem" in r) {
        error.textContent = r.problem;
        form.querySelector<HTMLElement>(`#${id}-${f.id}`)?.focus();
        return;
      }
      if (f.kind === "secret") secrets[f.id] = String(r.ok);
      else values[f.id] = r.ok;
    }
    const missing = fields.find((f) => isRequired(f) && f.kind === "secret" && (!s.secrets[f.id] || opts.fresh) && !secrets[f.id]);
    if (missing) {
      error.textContent = `Paste your ${m.label} ${missing.label.toLowerCase()} first.`;
      return;
    }
    const label = submit.textContent;
    submit.disabled = true;
    submit.textContent = Object.keys(secrets).length ? "Checking…" : "Saving…";
    try {
      const next = await saveSourceSettings(m.id, { values, secrets });
      done(next);
    } catch (err) {
      error.textContent = errorText(err, "Couldn't save that. Try again in a moment.");
      if (err instanceof SettingsApiError && err.field) form.querySelector<HTMLElement>(`#${id}-${err.field}`)?.focus();
      submit.disabled = false;
      submit.textContent = label;
      dirty();
    }
  });
  return form;
}

/** Forget everything a source is set up with, after asking. */
export async function forgetSource(m: SourceManifest, body: string): Promise<SourceSettingsState | null> {
  const ok = await confirmDialog({ title: `Remove ${m.label}?`, body, confirmLabel: "Remove", danger: true });
  if (!ok) return null;
  try {
    const s = await forgetSourceSettings(m.id);
    showToast(`${m.label} removed`, { icon: "trash" });
    return s;
  } catch (err) {
    showToast(errorText(err, "Couldn't remove it"), { icon: "close" });
    return null;
  }
}

// ---------- the page ----------

/** A source's page: its own panel when it has one, else the drawn one. */
export function sourcePage(id: string, opts: { back: () => void; /** Where back goes, as the link names it. Defaults to Services. */ backLabel?: string; page?: boolean; /** "What came from here" (components/provenance.ts), handed in so sources' own pages, which import this file, don't load the app's item sheets. */ cameFrom?: (m: SourceManifest) => HTMLElement }): { el: HTMLElement; destroy: () => void } {
  const m = manifestFor(id);
  const el = h("section", { class: "settings__section settings__section--source", "aria-label": m?.label ?? "Source" });
  if (!m) {
    el.append(h("div", { class: "card empty" }, h("p", { class: "empty__title" }, "Athena doesn't have that source"), h("p", { class: "empty__sub" }, "It may have been removed in an update.")));
    return { el, destroy: () => undefined };
  }
  // On a phone the page has its own way back; in the wide layout, a link above the page.
  if (!opts.page) {
    const back = h("button", { class: "acct-link ss-back", type: "button" }, icons.back(), opts.backLabel ?? "Services");
    back.addEventListener("click", opts.back);
    el.append(back);
  }
  let done: () => void = () => undefined;
  let alive = true;
  const ctx: SourcePanelContext = { manifest: m, changed: () => undefined, back: opts.back, page: opts.page };
  const panel = SOURCE_PANELS[id];
  if (panel) {
    void panel().then((p) => {
      if (!alive) return;
      const view = p.default(ctx);
      el.append(view.el);
      done = view.destroy;
    });
    return {
      el,
      destroy: () => {
        alive = false;
        done();
      },
    };
  }

  const body = h("div", { class: "note profile conn-detail ss-page" }, sourceHero(m, m.tagline, null, opts.page), h("span", { class: "skeleton", style: "height:120px;width:100%;border-radius:var(--radius-md)" }));
  el.append(body);
  let services: ServiceState[] | null = null;
  /** Shown once, straight after the save that set it up. */
  let offer: HTMLElement | null = null;
  // What it brought in, across every account: loaded once, kept across repaints.
  // What it brought in, from whoever opened the page (Settings): kept across repaints.
  const cameFrom = opts.cameFrom?.(m) ?? null;

  function paint(s: SourceSettingsState) {
    if (!alive) return;
    // A key to take away: say how. An optional value is cleared by emptying it.
    const saved = Object.values(s.secrets).some(Boolean);
    const forget = h("button", { class: "btn btn--ghost btn--sm", type: "button" }, `Remove ${m!.label}`);
    forget.addEventListener("click", async () => {
      const next = await forgetSource(m!, `Athena forgets its key and what you set here.${servicesOf(m!).length ? " What it did for you goes back to the built-in service, where there is one." : ""}`);
      if (next) paint(next);
    });
    body.replaceChildren(
      ...[
        sourceHero(m!, m!.tagline, sourceStatus(m!, s), opts.page),
        encryptionCallout(s, m!),
        offer,
        doesGroup(m!, services),
        cameFrom,
        m!.settings?.length
          ? group(
              "Settings",
              settingsForm(m!, s, async (next) => {
                showToast("Saved", { icon: "check" });
                if (!next.ready || s.ready) return paint(next);
                // Just set up: say what it does now, and offer what another source still does.
                services = await fetchServices().catch(() => services);
                offer = serviceOffer(m!, services, (sv) => {
                  services = sv;
                  offer = null;
                  paint(next);
                });
                paint(next);
                offer?.querySelector<HTMLElement>(".btn--primary")?.focus({ preventScroll: true });
              })
            )
          : null,
        s.state.saved_at ? h("p", { class: "form__hint ss-saved" }, `Changed ${relativeTime(String(s.state.saved_at))}.`) : null,
        saved ? h("div", { class: "ss-forget" }, forget) : null,
        privacyFoot(m!),
      ].filter((x): x is HTMLElement => !!x)
    );
  }

  void Promise.all([fetchSourceSettings(id), fetchServices().catch(() => null)])
    .then(([s, sv]) => {
      services = sv;
      paint(s);
    })
    .catch((err) => {
      if (!alive) return;
      body.replaceChildren(
        sourceHero(m, m.tagline, null, opts.page),
        h("div", { class: "card empty conn-empty" }, h("span", { class: "tile" }, icons[navigator.onLine ? "plug" : "wifiOff"]()), h("p", { class: "empty__title" }, navigator.onLine ? `Couldn't load ${m.label}` : "This needs a connection"), h("p", { class: "empty__sub" }, errorText(err, "Try again in a moment.")))
      );
    });
  return {
    el,
    destroy: () => {
      alive = false;
    },
  };
}
