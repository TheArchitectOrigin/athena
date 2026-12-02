// iCloud Contacts: CardDAV with an app-specific password (sources/_shared/apple/adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { APPLE_ID, ICLOUD_CARDDAV_URL, ICLOUD_HELP } from "../../lib/presets/apple";
import { ICLOUD_APP } from "../_shared/apple/setup";

export default defineSource({
  id: "icloud-contacts",
  label: "iCloud Contacts",
  tagline: "Names, numbers and birthdays",
  icon: "person",
  category: "email-calendar",
  order: 590,
  regions: "*",
  hosts: ["contacts.icloud.com"],
  url: ICLOUD_CARDDAV_URL,
  auth: "token",
  connections: [{ id: "token", auth: "token", via: "direct", provides: ["contacts"] }],
  capabilities: { contacts: {} },
  scope: "",
  ownClientLabel: "Apple",
  username: APPLE_ID,
  readTools: ["search_contacts", "get_contact", "list_contacts"],
  // In a Meetings collection, Contacts fills in each attendee in People (organisation, role, birthday).
  recipes: ["calendar-meetings", "custom"],
  ask: { tools: ["search_contacts", "get_contact"], kind: "page" },
  help: `${ICLOUD_HELP} Athena can read your contacts but never change them.`,
  app: ICLOUD_APP,
});
