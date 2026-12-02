// ElevenLabs' page in Settings → Services (#/settings/services/elevenlabs): the voice Athena talks in (Ask's Talk)
// and the ears for Talk and dictation, with the owner's own account. App only; opened through sources/panels.ts.
//
// - Not connected: where to get a key, and a place to paste it.
// - Connected: the voice, this month's credits, a "Hear it" test, what it does for Athena (picked in Services), and
//   how to replace or remove the key.
// - The voice picker: a sheet of the account's voices, each with a short sample to listen to before choosing.
//
// The key goes to the server once and is never shown again; this device only learns whether it's set
// (app/src/db/source-settings.ts). The form fields come from the manifest's `settings`.
import { h } from "../../app/src/lib/dom";
import { icons, type IconName } from "../../app/src/components/icons";
import { openSheet } from "../../app/src/components/sheet";
import { showToast } from "../../app/src/components/toast";
import { hueFor, initials, relativeTime } from "../../app/src/lib/format";
import { errorText, statusLine } from "../../app/src/lib/connectors-ui";
import { unlockAudio } from "../../app/src/lib/audio";
import { isSampleMode } from "../../app/src/db/api";
import { talkSpeak } from "../../app/src/db/voice-api";
import { fetchServices, fetchSettingOptions, fetchSourceSettings, saveSourceSettings, type ServiceState, type SourceSettingsState } from "../../app/src/db/source-settings";
import { doesGroup, encryptionCallout, fact, forgetSource, group, privacyFoot, serviceOffer, settingsForm, sourceHero, type SourcePanel, type SourcePanelContext } from "../../app/src/components/source-settings";
import "../../app/src/styles/voice.css";
import { dateFormat, numberFormat } from "../../lib/region";
import manifest from "./manifest";
import { brandLogo as logo } from "../../app/src/components/brand-logo";

const brandLogo = () => logo(manifest.id, "lg");

const KEYS_URL = "https://elevenlabs.io/app/settings/api-keys";
const SAMPLE_LINE = "Hi, I'm Athena. This is how I'll sound when we talk.";

/** A voice in the picker, from the source's voice list. */
interface Voice {
  id: string;
  name: string;
  /** The owner's own (cloned, designed, saved) rather than one of ElevenLabs' stock voices. */
  mine: boolean;
  traits: string;
  preview_url: string | null;
}

/** What the page shows, read from the source's settings. */
interface Status {
  connected: boolean;
  rejected: boolean;
  voice: { id: string; name: string } | null;
  connected_at: string | null;
  encryption: boolean;
  usage?: { tier: string; used: number; limit: number; resets_at: string | null } | null;
  usage_problem?: string;
  raw: SourceSettingsState;
}

function statusOf(s: SourceSettingsState): Status {
  const id = typeof s.values.voice === "string" ? s.values.voice : null;
  const live = s.live as { usage?: Status["usage"]; usage_problem?: string } | undefined;
  return {
    connected: !!s.secrets.api_key,
    rejected: s.state.problem === "bad_key",
    voice: id ? { id, name: s.state.labels?.voice ?? "Your voice" } : null,
    connected_at: s.state.connected_at ?? null,
    encryption: s.setup.encryption,
    ...(live ? { usage: live.usage ?? null, usage_problem: live.usage_problem } : {}),
    raw: s,
  };
}

// ---------- Small builders ----------

function action(icon: IconName, label: string, run: () => void | Promise<void>, opts: { danger?: boolean } = {}): HTMLButtonElement {
  const b = h(
    "button",
    { class: `profile__action${opts.danger ? " profile__action--muted profile__action--danger" : ""}`, type: "button" },
    h("span", { class: "profile__action-icon" }, icons[icon]()),
    h("span", { class: "profile__action-label" }, label)
  ) as HTMLButtonElement;
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      await run();
    } finally {
      b.disabled = false;
    }
  });
  return b;
}

/** A voice's face in a list: its initials on a hue from its name, like a person's. */
const voiceAvatar = (v: Pick<Voice, "name">) => h("span", { class: "avatar avatar--row", style: `--h:${hueFor(v.name)}`, "aria-hidden": "true" }, initials(v.name));

const numberFmt = () => numberFormat();
const dayFmt = () => dateFormat({ day: "numeric", month: "long" });

// ---------- Hearing a voice ----------

/** What's playing now (a sample or a test line), so starting another stops it. */
let playing: { stop: () => void } | null = null;

export function stopVoiceSample(): void {
  playing?.stop();
  playing = null;
}

/**
 * Play a voice: ElevenLabs' own sample when it has one (free, instant), or
 * otherwise (and for "Hear it") a line spoken with the real model, which
 * uses a few credits. Call from the tap itself so iOS allows the sound.
 */
export function playVoice(opts: { voiceId?: string; previewUrl?: string | null; real?: boolean; onEnd: () => void }): void {
  stopVoiceSample();
  let ended = false;
  const abort = new AbortController();
  let stopSound: () => void = () => abort.abort();
  const handle = {
    stop: () => {
      stopSound();
      finish();
    },
  };
  const finish = () => {
    if (ended) return;
    ended = true;
    if (playing === handle) playing = null;
    opts.onEnd();
  };
  playing = handle;

  if (opts.previewUrl && !opts.real) {
    const audio = new Audio(opts.previewUrl);
    stopSound = () => audio.pause();
    audio.addEventListener("ended", finish);
    audio.addEventListener("error", () => {
      if (!ended) showToast("Couldn't play that sample", { icon: "close" });
      finish();
    });
    void audio.play().catch(() => finish());
    return;
  }
  if (isSampleMode()) {
    showToast("Voices play once Athena is connected to your server", { icon: "play" });
    finish();
    return;
  }
  const ctx = unlockAudio();
  if (!ctx) {
    showToast("This browser can't play speech", { icon: "close" });
    finish();
    return;
  }
  void (async () => {
    try {
      const [{ body, sampleRate }, { playPcmStream }] = await Promise.all([talkSpeak(SAMPLE_LINE, { voiceId: opts.voiceId, source: manifest.id, signal: abort.signal }), import("../../app/src/talk/player")]);
      if (ended) return;
      const p = playPcmStream(ctx, body, sampleRate);
      stopSound = () => {
        abort.abort();
        p.stop();
      };
      await p.done;
    } catch (error) {
      if (!ended && (error as { name?: string })?.name !== "AbortError") showToast(errorText(error, "Couldn't play that voice"), { icon: "close", timeoutMs: 6000 });
    } finally {
      finish();
    }
  })();
}

// ---------- The page ----------

const panel: SourcePanel = (ctx: SourcePanelContext) => {
  const el = h("div", { class: "note profile conn-detail voice-detail" });
  let destroyed = false;
  let status: Status | null = null;
  let services: ServiceState[] | null = null;
  let replacing = false;
  /** Straight after connecting: the jobs another source still does, offered in one tap. */
  let offer: HTMLElement | null = null;

  function skeleton() {
    el.replaceChildren(
      h(
        "header",
        { class: "profile__hero conn-hero" },
        brandLogo(),
        h("span", { class: "skeleton", style: "height:22px;width:140px" }),
        h("span", { class: "skeleton", style: "height:14px;width:200px" })
      )
    );
  }

  async function load(fresh = true) {
    try {
      const [s, sv] = await Promise.all([fetchSourceSettings(manifest.id, { fresh }), fetchServices().catch(() => null)]);
      if (destroyed) return;
      status = statusOf(s);
      services = sv;
      paint();
    } catch (error) {
      if (destroyed) return;
      el.replaceChildren(
        h(
          "div",
          { class: "card empty conn-empty" },
          h("span", { class: "tile" }, icons[navigator.onLine ? "plug" : "wifiOff"]()),
          h("p", { class: "empty__title" }, navigator.onLine ? "Couldn't load ElevenLabs" : "This needs a connection"),
          h("p", { class: "empty__sub" }, navigator.onLine ? errorText(error, "Try again in a moment.") : "The key lives on Athena's server. Try again when you're online.")
        )
      );
    }
  }

  function update(s: SourceSettingsState) {
    // A reply without credits (picking a voice) keeps what's shown; one with them replaces it, problem and all.
    const next = statusOf(s);
    status = s.live || !next.connected ? next : { ...next, usage: status?.usage, usage_problem: status?.usage_problem };
    replacing = false;
    ctx.changed(s);
    paint();
  }

  function paint() {
    if (!status) return;
    const top = el.closest(".sheet__scroll, .notes__pane")?.scrollTop ?? 0;
    el.replaceChildren(...(status.connected && !replacing ? connectedView(status) : setupView(status)));
    el.closest(".sheet__scroll, .notes__pane")?.scrollTo({ top });
  }

  // ----- Not connected (or replacing the key): how to get a key, and a place to paste it -----
  function setupView(s: Status): HTMLElement[] {
    const form = settingsForm(
      manifest,
      s.raw,
      (next) => {
        const first = !status?.connected;
        update(next);
        if (first)
          void fetchServices().then((sv) => {
            if (destroyed) return;
            services = sv;
            offer = serviceOffer(manifest, sv, (after) => {
              services = after;
              offer = null;
              paint();
            });
            paint();
          }, () => undefined);
        const voice = statusOf(next).voice;
        showToast(voice ? `ElevenLabs is connected. Athena will speak as ${voice.name}` : "ElevenLabs is connected", { icon: "check", timeoutMs: 5000 });
      },
      // Shown in place when replacing; the stored key stays until a new one is accepted.
      { only: ["api_key"], submit: "Connect ElevenLabs", fresh: true }
    );
    form.classList.add("voice-form", "voice-form--clear");
    const step = (n: number, body: Array<string | HTMLElement>) => h("li", { class: "voice-step" }, h("span", { class: "voice-step__n", "aria-hidden": "true" }, String(n)), h("span", { class: "voice-step__body" }, ...body));
    const openLink = h("a", { class: "prop__link", href: KEYS_URL, target: "_blank", rel: "noopener noreferrer" }, "Open ElevenLabs");
    const keep = replacing
      ? (() => {
          const b = h("button", { class: "btn btn--ghost btn--block", type: "button" }, "Keep the current key");
          b.addEventListener("click", () => {
            replacing = false;
            paint();
          });
          return b;
        })()
      : null;

    return [
      sourceHero(manifest, "Talk with Athena, out loud", statusLine("muted", replacing ? "Replacing the key" : "Not connected"), ctx.page),
      encryptionCallout(s.raw, manifest),
      h("p", { class: "voice-intro" }, "With your own ElevenLabs account you can talk with Athena in Ask: you speak, Athena answers out loud, and it keeps listening until you end it. It can write down dictation in notes too."),
      group(
        "Get a key",
        h(
          "ol",
          { class: "card voice-steps" },
          step(1, ["Sign in to ElevenLabs and open API keys. ", openLink]),
          step(2, ["Create a key. If you restrict it, allow Text to Speech, Speech to Text, Voices and User (read), and leave the IP allowlist off."]),
          step(3, ["Copy the key and paste it below."])
        )
      ),
      form,
      keep,
      h("p", { class: "conn-foot" }, icons.check(), "Kept encrypted on Athena's server, never on this device."),
    ].filter((x): x is HTMLElement => !!x);
  }

  // ----- Connected -----
  function connectedView(s: Status): HTMLElement[] {
    const rejected = s.rejected;
    const outOfCredits = s.usage_problem === "no_credits" || (!!s.usage && s.usage.limit > 0 && s.usage.used >= s.usage.limit);

    const hearBtn = action("play", "Hear it", () => {
      if (!s.voice) return;
      hearBtn.classList.add("is-playing");
      hearBtn.querySelector(".profile__action-label")!.textContent = "Playing…";
      playVoice({
        voiceId: s.voice.id,
        real: true,
        onEnd: () => {
          hearBtn.classList.remove("is-playing");
          const label = hearBtn.querySelector(".profile__action-label");
          if (label) label.textContent = "Hear it";
        },
      });
    });
    hearBtn.disabled = !s.voice || rejected;

    const replaceKey = () => {
      replacing = true;
      paint();
      el.querySelector<HTMLInputElement>('input[type="password"]')?.focus();
    };

    async function remove() {
      stopVoiceSample();
      const next = await forgetSource(
        manifest,
        "Athena forgets your key and stops using ElevenLabs. Talk won't work until you add a key again, and listening goes back to the built-in service. To revoke the key completely, delete it in ElevenLabs too."
      );
      if (next) update(next);
    }

    const voiceBtn = h(
      "button",
      { class: "row voice-current", type: "button" },
      s.voice ? voiceAvatar(s.voice) : h("span", { class: "tile tile--sm" }, icons.person()),
      h("span", { class: "row__body" }, h("span", { class: "row__title" }, s.voice?.name ?? "Pick a voice"), h("span", { class: "row__meta" }, s.voice ? "Athena's voice in Talk" : "Athena needs a voice to talk")),
      h("span", { class: "row__trail" }, h("span", { class: "row__meta" }, "Change"), h("span", { class: "row__chevron", "aria-hidden": "true" }, icons.chevronRight()))
    );
    voiceBtn.addEventListener("click", () => openVoicePicker(s.voice?.id ?? null, update));

    const usage = s.usage;
    const usageGroup = usage
      ? group(
          "This month",
          h(
            "div",
            { class: "card card--flush fields" },
            h(
              "div",
              { class: "prop prop--fact voice-usage" },
              h("span", { class: "prop__label" }, "Credits used"),
              h(
                "span",
                { class: "prop__value" },
                h("span", { class: "voice-usage__text" }, `${numberFmt().format(usage.used)} of ${numberFmt().format(usage.limit)}`),
                h(
                  "span",
                  {
                    class: `voice-usage__meter${outOfCredits ? " is-full" : ""}`,
                    role: "meter",
                    "aria-label": "Credits used this month",
                    "aria-valuemin": "0",
                    "aria-valuemax": String(usage.limit),
                    "aria-valuenow": String(Math.min(usage.used, usage.limit)),
                  },
                  h("span", { style: `width:${usage.limit ? Math.min(100, (usage.used / usage.limit) * 100).toFixed(1) : 0}%` })
                )
              )
            ),
            usage.resets_at ? fact("Resets", dayFmt().format(new Date(usage.resets_at))) : null,
            usage.tier ? fact("Plan", usage.tier.charAt(0).toUpperCase() + usage.tier.slice(1).replace(/_/g, " ")) : null
          ),
          h("p", { class: "form__hint" }, "Each character Athena says uses a credit. Listening is billed by the minute.")
        )
      : null;

    const callout =
      rejected || outOfCredits
        ? h(
            "div",
            { class: `conn-callout conn-callout--${rejected ? "warn" : "bad"}` },
            h("span", { class: "conn-callout__icon" }, icons[rejected ? "plug" : "clock"]()),
            h(
              "div",
              { class: "conn-callout__body" },
              h("p", { class: "conn-callout__title" }, rejected ? "ElevenLabs refused the key" : "Out of credits this month"),
              h("p", { class: "conn-callout__sub" }, rejected ? "It may have been deleted or changed in ElevenLabs. Paste a new one to keep talking." : "Talk works again when your plan renews, or after you add credits in ElevenLabs.")
            ),
            rejected
              ? (() => {
                  const b = h("button", { class: "btn btn--primary btn--sm", type: "button" }, "Replace key");
                  b.addEventListener("click", replaceKey);
                  return b;
                })()
              : null
          )
        : null;

    const toServices = h("button", { class: "acct-link", type: "button" }, "Choose in Services");
    toServices.addEventListener("click", ctx.back);

    return [
      sourceHero(manifest, "Speaks and listens in Talk and dictation", statusLine(rejected ? "warn" : "good", rejected ? "Key refused" : "Connected"), ctx.page),
      callout,
      offer,
      h(
        "div",
        { class: "profile__actions", role: "group", "aria-label": "ElevenLabs actions" },
        hearBtn,
        action("person", "Voice", () => openVoicePicker(s.voice?.id ?? null, update)),
        action("key", "New key", replaceKey),
        action("trash", "Remove", remove, { danger: true })
      ),
      group("Voice", h("div", { class: "card card--flush list" }, voiceBtn)),
      usageGroup,
      doesGroup(manifest, services),
      h("p", { class: "form__hint voice-services" }, "Which service listens and speaks, and the backup for dictation, are set in Services. ", toServices),
      s.connected_at ? group("Details", h("div", { class: "card card--flush fields" }, fact("Added", relativeTime(s.connected_at)))) : null,
      privacyFoot(manifest, "Your key is kept encrypted on Athena's server. This device never holds it."),
    ].filter((x): x is HTMLElement => !!x);
  }

  skeleton();
  void load();
  return {
    el,
    destroy() {
      destroyed = true;
      stopVoiceSample();
    },
  };
};

export default panel;

// ---------- The voice picker ----------

export function openVoicePicker(currentId: string | null, chosen: (s: SourceSettingsState) => void): void {
  let selected = currentId;
  let voices: Voice[] = [];
  const list = h("div", { class: "voice-picker__list" }, h("div", { class: "card card--flush list" }, ...[0, 1, 2, 3].map(() => h("div", { class: "row" }, h("span", { class: "skeleton", style: "height:36px;width:36px;border-radius:50%" }), h("span", { class: "row__body" }, h("span", { class: "skeleton", style: "height:12px;width:40%" }), h("span", { class: "skeleton", style: "height:10px;width:60%;margin-top:var(--space-2xs-xs)" })), h("span", {})))));
  const search = h("input", { type: "search", placeholder: "Search voices", autocomplete: "off", "aria-label": "Search voices", enterkeyhint: "search" }) as HTMLInputElement;
  const searchBox = h("label", { class: "search voice-picker__search", hidden: true }, icons.search(), search);
  const body = h("div", { class: "voice-picker" }, h("p", { class: "form__hint voice-picker__hint" }, "Play a voice to hear it, then tap its name to use it."), searchBox, list);
  const sheet = openSheet({
    label: "Choose a voice",
    title: "Choose a voice",
    body,
    variant: "tall",
    onClose: () => stopVoiceSample(),
  });

  /** Which play button is showing "stop". */
  let playingId: string | null = null;

  function row(v: Voice): HTMLElement {
    const isSel = v.id === selected;
    const isPlaying = v.id === playingId;
    const play = h(
      "button",
      { class: `voice-play${isPlaying ? " is-playing" : ""}`, type: "button", "aria-label": isPlaying ? `Stop ${v.name}` : `Hear ${v.name}` },
      icons[isPlaying ? "close" : "play"]()
    ) as HTMLButtonElement;
    play.addEventListener("click", () => {
      if (playingId === v.id) {
        stopVoiceSample();
        return;
      }
      playingId = v.id;
      paint();
      playVoice({
        voiceId: v.id,
        previewUrl: v.preview_url,
        onEnd: () => {
          if (playingId === v.id) playingId = null;
          paint();
        },
      });
    });
    const pick = h(
      "button",
      { class: "voice-row__pick", type: "button", "aria-pressed": String(isSel) },
      h("span", { class: "row__body" }, h("span", { class: "row__title" }, v.name), h("span", { class: "row__meta" }, v.traits || (v.mine ? "Your voice" : "ElevenLabs voice"))),
      isSel ? h("span", { class: "voice-row__check", "aria-hidden": "true" }, icons.check()) : h("span", {})
    );
    pick.addEventListener("click", async () => {
      if (selected === v.id) return;
      const before = selected;
      selected = v.id;
      paint();
      try {
        const s = await saveSourceSettings(manifest.id, { values: { voice: v.id } });
        chosen(s);
        showToast(`Athena will speak as ${v.name}`, { icon: "check" });
      } catch (err) {
        selected = before;
        paint();
        showToast(errorText(err, "Couldn't change the voice"), { icon: "close", timeoutMs: 6000 });
      }
    });
    return h("div", { class: `row voice-row${isSel ? " is-selected" : ""}` }, play, pick);
  }

  function paint() {
    const q = search.value.trim().toLowerCase();
    const shown = voices.filter((v) => !q || `${v.name} ${v.traits}`.toLowerCase().includes(q));
    const mine = shown.filter((v) => v.mine);
    const stock = shown.filter((v) => !v.mine);
    const section = (label: string, items: Voice[]) => (items.length ? group(label, h("div", { class: "card card--flush list" }, ...items.map(row))) : null);
    list.replaceChildren(
      ...[
        section("Your voices", mine),
        section(mine.length ? "ElevenLabs voices" : "Voices", stock),
        shown.length ? null : h("p", { class: "form__hint" }, q ? `No voice matches “${search.value.trim()}”.` : "This account has no voices yet. Add one in ElevenLabs, then come back."),
        voices.some((v) => !v.preview_url)
          ? h("p", { class: "form__hint" }, "ElevenLabs' samples are free to play. A voice without one speaks a short line instead, which uses a few credits.")
          : null,
      ].filter((x): x is HTMLElement => !!x)
    );
  }

  search.addEventListener("input", paint);
  void fetchSettingOptions(manifest.id, "voice")
    .then((r) => {
      voices = r.options.map((o) => ({ id: o.value, name: o.label, mine: o.group === "Your voices", traits: o.detail ?? "", preview_url: o.preview ?? null }));
      selected = r.selected ?? selected;
      searchBox.hidden = voices.length <= 8;
      paint();
    })
    .catch((err) => {
      list.replaceChildren(
        h("div", { class: "card empty conn-empty" }, h("span", { class: "tile" }, icons.plug()), h("p", { class: "empty__title" }, "Couldn't load your voices"), h("p", { class: "empty__sub" }, errorText(err, "Try again in a moment.")))
      );
    });
  void sheet;
}
