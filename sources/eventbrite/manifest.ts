// Eventbrite: events the owner booked tickets for, read with their own private token (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const EVENTBRITE_API_URL = "https://www.eventbriteapi.com/v3";

export default defineSource({
  id: "eventbrite",
  label: "Eventbrite",
  tagline: "Events you've booked tickets for",
  icon: "ticket",
  category: "travel",
  order: 900,
  regions: "*",
  hosts: ["www.eventbriteapi.com"],
  lifeLog: { step: { order: 130, text: "Eventbrite: list_orders with date and when: past. One other entry per event on the day it happened: title = the event, subtitle = \"19:00 · the venue, the town\", url = its link, minutes when given, group \"Events\"; external_id = the order_id. Never a price or who else went." }, rule: "Eventbrite", noteHosts: /(^|\.)eventbrite\.[a-z.]+$/ },
  aliases: ["tickets", "events", "gigs", "talks"],
  url: EVENTBRITE_API_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["other"], whole: true } },
  loadsHistory: true,
  scope: "",
  readTools: ["list_orders"],
  recipes: ["life-log", "plays-watches", "custom"],
  saves: [{ title: "Events you went to", sub: "On your days, with the venue's name" }],
  setup: {
    minutes: 3,
    steps: [
      { title: "Open Eventbrite's API keys page", sub: "Sign in with the account you buy tickets with.", open: "https://www.eventbrite.com/platform/api-keys" },
      { title: "Create an API key", sub: "Fill in the short form; any app name and website will do. Then open the key." },
    ],
    paste: { title: "Paste the private token here", sub: "Not the API key or client secret: the one labelled Private token." },
    heads_up: "Eventbrite's private token works for your whole account, so keep it to yourself. Athena only reads your ticket orders, and never buys, cancels or changes anything.",
  },
  ask: { tools: ["list_orders"], kind: "event", item: () => "event" },
  // Events that happened since: an order bought today for next month is not a day's activity.
  glance: { tools: ["list_orders"], args: { when: "past" } },
  activity: "the events you went to",
  help: "Athena reads the orders you placed on Eventbrite: the event, its date and the venue's name. It never reads the price, your address or anything about other guests.",
});
