/**
 * Service marks for Settings' Accounts and Collections, so an account reads at a glance the
 * way it does in a phone's settings: Gmail's envelope, Calendar's 31, Slack's
 * pinwheel. Drawn inline (nothing fetched, so they work offline and leak
 * nothing about which services you use), in the services' own colours where
 * those are fixed, and in the theme's ink where the mark is monochrome.
 * Custom servers show the logo their server advertised (fetched and stored
 * by Athena's server, see netlify/lib/connectors/icons.ts), or a plug.
 */

import { h, svg } from "../lib/dom";
import { icons } from "./icons";
import { presetFor } from "../../../lib/connector-presets";
import { darkSource } from "../lib/appearance";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import { SOURCE_MARKS } from "../../../sources/marks";

/**
 * Marks not yet in a source's folder. Every other mark is sources/<id>/mark.ts. Slack's moves to sources/slack/ with
 * the chat channel work; ElevenLabs is the voice connection, not a source.
 */
const OWN_MARKS: Record<string, string> = {
  // slack.com/media-kit (checked 9 Nov 2026)
  slack: `<svg viewBox="0 0 54 54" aria-hidden="true"><path fill="#36c5f0" d="M19.712.133a5.381 5.381 0 0 0-5.376 5.387 5.381 5.381 0 0 0 5.376 5.386h5.376V5.52A5.381 5.381 0 0 0 19.712.133m0 14.365H5.376A5.381 5.381 0 0 0 0 19.884a5.381 5.381 0 0 0 5.376 5.387h14.336a5.381 5.381 0 0 0 5.376-5.387 5.381 5.381 0 0 0-5.376-5.386"/><path fill="#2eb67d" d="M53.76 19.884a5.381 5.381 0 0 0-5.376-5.386 5.381 5.381 0 0 0-5.376 5.386v5.387h5.376a5.381 5.381 0 0 0 5.376-5.387m-14.336 0V5.52A5.381 5.381 0 0 0 34.048.133a5.381 5.381 0 0 0-5.376 5.387v14.364a5.381 5.381 0 0 0 5.376 5.387 5.381 5.381 0 0 0 5.376-5.387"/><path fill="#ecb22e" d="M34.048 54a5.381 5.381 0 0 0 5.376-5.387 5.381 5.381 0 0 0-5.376-5.386h-5.376v5.386A5.381 5.381 0 0 0 34.048 54m0-14.365h14.336a5.381 5.381 0 0 0 5.376-5.386 5.381 5.381 0 0 0-5.376-5.387H34.048a5.381 5.381 0 0 0-5.376 5.387 5.381 5.381 0 0 0 5.376 5.386"/><path fill="#e01e5a" d="M0 34.249a5.381 5.381 0 0 0 5.376 5.386 5.381 5.381 0 0 0 5.376-5.386v-5.387H5.376A5.381 5.381 0 0 0 0 34.25m14.336-.001v14.364A5.381 5.381 0 0 0 19.712 54a5.381 5.381 0 0 0 5.376-5.387V34.25a5.381 5.381 0 0 0-5.376-5.387 5.381 5.381 0 0 0-5.376 5.387"/></svg>`,
  // elevenlabs.io/brand (checked 9 Nov 2026)
  elevenlabs: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.6" y="4.5" width="2" height="15" rx="0.4" fill="currentColor"/><rect x="13.4" y="4.5" width="2" height="15" rx="0.4" fill="currentColor"/></svg>`,
};

const MARKS: Record<string, string> = { ...SOURCE_MARKS, ...OWN_MARKS };

export type LogoSize = "sm" | "md" | "lg";

/**
 * Services with no mark Athena can draw faithfully: no official vector is
 * published, or the brand is a wordmark only.
 * Rather than invent one, they show their preset's category icon. A source
 * says so in its manifest (`app.noMark`). "custom" is any MCP server, which
 * shows the logo it advertises or a plug.
 */
export const ICON_FALLBACK: readonly string[] = ["custom", ...SOURCE_MANIFESTS.filter((m) => m.app?.noMark).map((m) => m.id)];

/** Does this preset have a drawn mark? (brand-logo.test.ts: every preset has one or is in ICON_FALLBACK.) */
export const hasMark = (provider: string): boolean => provider in MARKS;

/** A service's mark in a rounded tile. `provider` is a preset id from lib/connector-presets.ts. */
export function brandLogo(provider: string, size: LogoSize = "md"): HTMLElement {
  const known = provider in MARKS;
  const preset = known ? undefined : presetFor(provider);
  // A known service without a mark shows its category icon; anything else (a custom server) the plug.
  const icon = preset && preset.id !== "custom" ? icons[preset.icon as keyof typeof icons] : undefined;
  const el = document.createElement("span");
  el.className = `logo logo--${size} logo--${known ? provider : icon ? "icon" : "custom"}`;
  el.setAttribute("aria-hidden", "true");
  el.append(known ? svg(MARKS[provider]) : (icon ?? icons.plug)());
  return el;
}

/** Only data: images, which is all the server ever stores; anything else is ignored. */
const isDataImage = (src: string | undefined): src is string => !!src && /^data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/.test(src);

/**
 * An account's logo: the drawn mark for a known service, otherwise the logo
 * its server advertised — with a dark-mode variant when it has one — or a plug.
 */
export function connectorLogo(c: { provider: string; server_info?: { icon?: { light?: string; dark?: string } } }, size: LogoSize = "md"): HTMLElement {
  const icon = c.server_info?.icon;
  const light = isDataImage(icon?.light) ? icon!.light : undefined;
  const dark = isDataImage(icon?.dark) ? icon!.dark : undefined;
  if (c.provider in MARKS || (!light && !dark)) return brandLogo(c.provider, size);
  const img = h("img", { src: light ?? dark!, alt: "", decoding: "async", draggable: "false" });
  const el = document.createElement("span");
  el.className = `logo logo--${size} logo--image`;
  el.setAttribute("aria-hidden", "true");
  el.append(dark && light ? h("picture", {}, darkSource(dark), img) : img);
  return el;
}
