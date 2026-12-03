/**
 * Settings' map: every section and the pages inside them, in the order the
 * navigation lists them. views/settings.ts draws it, and ⌘K (components/jump.ts)
 * offers every page by name, so a section added here can be found both ways.
 * Words and icons only, no DOM, so ⌘K doesn't load Settings' code to list it.
 *
 * Sections sit in groups. Features is one section whose page lists the settings
 * that belong to one part of Athena (Days, Check-ins, To do, Drafts, Recipes);
 * each of those is a page inside it, as Maps and artwork is inside Services.
 */
import type { IconName } from "../components/icons";
import { KIND_WORD } from "#lib/custom-kind-words";

export type ConnectorSection = "sources" | "iphone";

export type SettingsSection =
  | "services"
  | "about"
  | "appearance"
  | "fields"
  | "tags"
  | typeof KIND_WORD.slug
  | ConnectorSection
  | "health"
  | "maps"
  | "features"
  | "days"
  | "checkins"
  | "todo"
  | "drafts"
  | "recipes"
  | "notifications"
  | "reminders"
  | "knows"
  | "api-keys"
  | "ask"
  | "ask-activity"
  | "skills"
  | "models"
  | "spend"
  | "athena";

export interface SectionInfo {
  id: SettingsSection;
  label: string;
  detail: string;
  icon: IconName;
  /** Other words someone might type for it in ⌘K. */
  also?: string;
}

export const SOURCES_SECTION: SectionInfo & { id: "sources" } = {
  id: "sources",
  label: "Sources",
  detail: "Where Athena reads from, and what it saves",
  icon: "plug",
  also: "connectors accounts connect",
};

export const IPHONE_SECTION: SectionInfo & { id: "iphone" } = {
  id: "iphone",
  label: "From your iPhone",
  detail: "Siri, the share sheet, Health and habits",
  icon: "phone",
  also: "shortcut siri share",
};

/** The pages inside Features: settings that belong to one part of Athena. */
export const FEATURE_PAGES: SectionInfo[] = [
  { id: "days", label: "Days", detail: "How your mood looks", icon: "calendar", also: "mood journal" },
  { id: "checkins", label: "Check-ins", detail: "Morning and evening questions", icon: "chat", also: "morning evening questions" },
  { id: "todo", label: "To do", detail: "Areas, and where you do things", icon: "loop", also: "areas where contexts tasks" },
  { id: "drafts", label: "Drafts", detail: "Messaging apps you use", icon: "pen", also: "messaging whatsapp" },
  { id: "recipes", label: "Recipes", detail: "Pantry staples and units", icon: "pot", also: "pantry units cooking" },
];

/** Settings' sections, in groups, in the order the navigation lists them. */
export const SETTINGS_GROUPS: Array<{ label: string | null; sections: SectionInfo[] }> = [
  {
    label: null,
    sections: [
      { id: "about", label: "About you", detail: "What Athena knows about you, and setup", icon: "person", also: "profile name" },
      { id: "features", label: "Features", detail: "Days, check-ins, to do, drafts and recipes", icon: "toggle" },
      { id: "appearance", label: "Appearance", detail: "Mode, theme, font and text size", icon: "contrast", also: "dark light theme font" },
      { id: "notifications", label: "Notifications", detail: "What reaches your phone, and when", icon: "bell", also: "push alerts quiet" },
    ],
  },
  {
    label: "Your data",
    sections: [
      { id: "fields", label: "Your fields", detail: "Your own details on people, places, films and more", icon: "sliders", also: "custom fields" },
      { id: KIND_WORD.slug, label: KIND_WORD.yours, detail: KIND_WORD.detail, icon: "folder", also: "kinds records" },
      { id: "tags", label: "Tags", detail: "Rename, merge, colour or remove your notes' tags", icon: "tag" },
    ],
  },
  {
    label: "AI",
    sections: [
      { id: "ask", label: "Ask", detail: "Skills, transactions, and what Ask did", icon: "sparkle", also: "assistant chat" },
      { id: "models", label: "AI models", detail: "Which model does each job", icon: "bulb", also: "claude ollama openai" },
      { id: "spend", label: "AI spend", detail: "What Athena's AI cost, and a daily budget", icon: "wallet", also: "cost budget" },
    ],
  },
  {
    label: "Your sources",
    sections: [
      SOURCES_SECTION,
      { id: "services", label: "Services", detail: "Voice, maps, artwork, search and exchange rates", icon: "headphones", also: "voice elevenlabs search" },
      { id: "health", label: "Health", detail: "Where sleep, steps, workouts and weight come from", icon: "heart" },
      IPHONE_SECTION,
    ],
  },
  {
    label: null,
    sections: [
      { id: "api-keys", label: "API keys", detail: "For your iPhone's Shortcut, agents or scripts", icon: "key", also: "token mcp" },
      { id: "athena", label: "About Athena", detail: "Version, updates, and details for a bug report", icon: "laptop", also: "version update bug" },
    ],
  },
];

export const SETTINGS_SECTIONS: SectionInfo[] = SETTINGS_GROUPS.flatMap((g) => g.sections);

/** Pages one step inside a section, reached from it rather than listed: their parent's row stays lit. */
export const SUBPAGES: Partial<Record<SettingsSection, SettingsSection>> = {
  reminders: "notifications",
  knows: "about",
  "ask-activity": "ask",
  maps: "services",
  ...Object.fromEntries(FEATURE_PAGES.map((p) => [p.id, "features"])),
};

/** Old addresses: the Accounts and Collections pages are Sources now, Voice is in Services. */
export const SETTINGS_ALIASES: Record<string, SettingsSection> = { accounts: "sources", collections: "sources", voice: "services" };

/** The pages inside sections that ⌘K offers by name, besides the feature pages. */
const INNER_PAGES: Array<SectionInfo & { parent: SettingsSection }> = [
  { id: "maps", parent: "services", label: "Maps and artwork", detail: "Day maps, posters and covers", icon: "pin", also: "map key tmdb posters covers" },
  { id: "reminders", parent: "notifications", label: "Reminders", detail: "Your own reminders, once or on repeat", icon: "clock", also: "remind alarm" },
  { id: "knows", parent: "about", label: "What Athena knows", detail: "Things you told Ask, and what Athena learned", icon: "sparkle", also: "memory facts" },
];

/** Every Settings page ⌘K can open: each section, then the pages inside them, with where each one is. */
export function settingsPlaces(): Array<{ id: SettingsSection; label: string; where: string; icon: IconName; also?: string }> {
  const labelOf = (id: SettingsSection) => SETTINGS_SECTIONS.find((s) => s.id === id)?.label ?? "";
  return [
    ...SETTINGS_SECTIONS.map((s) => ({ id: s.id, label: s.label, where: "Settings", icon: s.icon, also: [s.detail, s.also].filter(Boolean).join(" ") })),
    ...FEATURE_PAGES.map((p) => ({ id: p.id, label: `${p.label} settings`, where: "Settings · Features", icon: p.icon, also: [p.detail, p.also].filter(Boolean).join(" ") })),
    ...INNER_PAGES.map((p) => ({ id: p.id, label: p.label, where: `Settings · ${labelOf(p.parent)}`, icon: p.icon, also: [p.detail, p.also].filter(Boolean).join(" ") })),
  ];
}
