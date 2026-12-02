/**
 * Service marks for Settings' Accounts and Collections, so an account reads at a glance the
 * way it does in a phone's settings: Gmail's envelope, Calendar's 31, Notion's
 * N. Drawn inline (nothing fetched, so they work offline and leak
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

const MARKS: Record<string, string> = SOURCE_MARKS;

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
  // A source with no account in the directory (a service's) still has its manifest's icon.
  const preset = known ? undefined : (SOURCE_MANIFESTS.find((m) => m.id === provider && m.account === false) ?? presetFor(provider));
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
