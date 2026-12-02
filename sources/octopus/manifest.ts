// Octopus Energy: half-hourly electricity and gas from the owner's meters (./adapter.ts). Never offered to Claude.
import { defineSource } from "../../lib/sources/types";
import type { EnergyCapability } from "../../lib/capabilities/energy";
import { OCTOPUS_FIELDS } from "../../lib/presets/octopus-meters";

export default defineSource({
  id: "octopus",
  label: "Octopus Energy",
  tagline: "Your electricity and gas, half hour by half hour",
  icon: "home",
  category: "home",
  order: 850,
  regions: ["GB"],
  hosts: ["api.octopus.energy"],
  url: "",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["energy"] }],
  capabilities: { energy: { fuels: ["electricity", "gas"], interval: "30m", tariff: true } satisfies EnergyCapability },
  loadsHistory: true,
  scope: "",
  aliases: ["electricity", "energy", "smart meter", "gas", "kwh"],
  address: { section: "Your meters", label: "Meters", missing: OCTOPUS_FIELDS.none, text: true, fields: OCTOPUS_FIELDS },
  urlHint: "1200012345678 21L1234567",
  readTools: ["consumption"],
  recipes: ["home"],
  saves: [{ title: "Energy, half hour by half hour", sub: "For House, priced at your tariff when you add your account number" }],
  savesTo: "House",
  setup: {
    minutes: 2,
    steps: [
      { title: "Sign in at octopus.energy/dashboard/developer", sub: "Your Octopus account's developer page.", open: "https://octopus.energy/dashboard/new/accounts/personal-details/api-access" },
      { title: "Copy your API key", sub: "The same page lists your meters: an MPAN and serial for electricity, an MPRN and serial for gas." },
      { title: "Add your meters below the key", sub: "Electricity, gas or both. Or type your account number and Athena finds them. Switch on m³ if your gas meter is a SMETS2 smart meter." },
    ],
    paste: { title: "Paste the API key here", sub: "Athena only reads your meters. You need a smart meter for half-hourly figures." },
  },
  help: "Athena reads how much electricity and gas you used each half hour, from whichever meters you add. Half-hourly use shows when you're home, so Athena encrypts it and shows it only to you: on the House page, and on Days if you turn Home on in Settings → Days.",
  app: { noMark: true },
});
