/**
 * The ways out of a draft that aren't an API call: links the device opens
 * with the words already filled in. Built in the app on tap, so the owner's
 * edits go with them; nothing leaves Athena and nothing is sent. The owner
 * presses Send in Messages, WhatsApp, Telegram or their mail app. A chat
 * service's links are its own (lib/capabilities/chat.ts).
 *
 *  - Text: `sms:<number>?&body=…` (the `?&` form works on iOS and Android).
 *  - WhatsApp: `https://wa.me/<number>?text=…`, the number in international
 *    form, digits only. No number: wa.me lets them pick the chat.
 *  - Telegram: `https://t.me/share/url?url=…`, Telegram's share picker
 *    with the text filled in (the owner picks the chat). Signal has no
 *    link that carries text, so it isn't offered.
 *  - Email: `mailto:` with subject and body.
 */

import { locale as ownerLocale } from "./region";

/** Dialling codes for the regions people most often write from, for numbers saved without one. */
const DIALLING: Record<string, string> = {
  GB: "44", IE: "353", US: "1", CA: "1", AU: "61", NZ: "64", FR: "33", DE: "49", ES: "34", IT: "39", NL: "31", BE: "32", PT: "351",
  CH: "41", AT: "43", SE: "46", NO: "47", DK: "45", FI: "358", PL: "48", IN: "91", ZA: "27", SG: "65", HK: "852", JP: "81",
};

/** ownerLocale() → "44". Unknown regions give null. */
export function diallingCode(locale: string | undefined): string | null {
  const region = locale?.match(/[-_]([A-Za-z]{2})\b/)?.[1]?.toUpperCase();
  return (region && DIALLING[region]) || null;
}

const enc = (s: string) => encodeURIComponent(s);

/**
 * A phone number as wa.me wants it: international, digits only, no + or 00.
 * "+44 7700 900123", "0044…" and "(0)7700…" all work; a national number
 * ("07700 900123") gets `country` in place of its leading 0. Null when it
 * can't be made international or is too short to be a number.
 */
export function internationalDigits(raw: string, country: string | null = null): string | null {
  const s = raw.trim().replace(/\(0\)/g, "");
  let digits: string;
  if (s.startsWith("+")) digits = s.slice(1).replace(/\D/g, "");
  else {
    const d = s.replace(/\D/g, "");
    if (d.startsWith("00")) digits = d.slice(2);
    else if (d.startsWith("0") && country) digits = `${country}${d.replace(/^0+/, "")}`;
    // US/Canada numbers are often saved as 1 then ten digits, or ten digits alone.
    else if (country === "1" && d.length === 10) digits = `1${d}`;
    else if (d.length >= 11 && !d.startsWith("0")) digits = d;
    else return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** A number for the sms: link: + and digits only, as typed when it can't be made international. */
export function dialable(raw: string, country: string | null = null): string {
  const intl = internationalDigits(raw, country);
  if (intl) return `+${intl}`;
  return raw.replace(/[^\d+]/g, "");
}

/** Open Messages with the text filled in. Without a number the owner picks who it goes to. */
export function smsLink(phone: string | null | undefined, body: string, country: string | null = null): string {
  const to = phone ? dialable(phone, country) : "";
  return `sms:${to}?&body=${enc(body)}`;
}

/** Open WhatsApp with the text filled in, in the chat with that number when it's known. */
export function whatsappLink(phone: string | null | undefined, body: string, country: string | null = null): string {
  const to = phone ? internationalDigits(phone, country) : null;
  return `https://wa.me/${to ?? ""}?text=${enc(body)}`;
}

/** Open Telegram's share picker with the text filled in. The text goes in `url`, which Telegram shows as the message. */
export function telegramLink(body: string): string {
  return `https://t.me/share/url?url=${enc(body)}`;
}

/** A ready-filled email in the owner's mail app. Spaces as %20, which every mail app reads. */
export function mailtoLink(to: string[], subject: string, body: string): string {
  const q = [subject ? `subject=${enc(subject)}` : "", body ? `body=${enc(body)}` : ""].filter(Boolean).join("&");
  return `mailto:${to.map(enc).join(",")}${q ? `?${q}` : ""}`;
}
