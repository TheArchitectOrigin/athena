// DVLA's Vehicle Enquiry: a car's tax and MOT dates, from a key the owner pastes (the car sync, lib/car-sync.ts).
import { defineSource } from "../../lib/sources/types";
import { DVLA_REGISTER_URL } from "../../lib/presets/car";

export default defineSource({
  id: "dvla",
  label: "DVLA",
  tagline: "Tax and MOT dates for your car",
  icon: "car",
  category: "travel",
  order: 800,
  regions: ["GB"],
  hosts: ["driver-vehicle-licensing.api.gov.uk"],
  aliases: ["car", "vehicle", "car tax", "road tax", "vehicle tax", "mot", "vehicle enquiry", "ves", "dvla", "registration"],
  url: "https://driver-vehicle-licensing.api.gov.uk",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["vehicle"] }],
  capabilities: { vehicle: { country: "GB" } },
  dues: {
    inspection: { label: "MOT", remind: [30, 7, 0], prompt: "Help me book an MOT for the {label}" },
    tax: { label: "Car tax", remind: [30, 7, 0], prompt: "What do I need to renew the tax on the {label}?" },
  },
  scope: "",
  readTools: [],
  recipes: [],
  setup: {
    minutes: 5,
    steps: [
      {
        title: "Ask DVLA for a Vehicle Enquiry key",
        sub: "It's free. DVLA sometimes stops taking new requests for a while. If it has, the DVSA key on its own still gives your MOT date.",
        open: DVLA_REGISTER_URL,
      },
      { title: "Copy the key from DVLA's email" },
    ],
    paste: { title: "Paste the key here", sub: "Athena checks it without sending a registration." },
  },
  help: "Once a day, Athena sends DVLA the registration numbers you add and gets back each car's make, colour, year, tax status and MOT expiry. Tax and MOT dates go into Life admin, with a reminder about 30 days and 7 days before. Nothing else is sent.",
  live: {
    meta: "Tax and MOT dates",
    foot: "Athena sends DVLA only the registration numbers you add.",
    added: { title: "Tax and MOT dates in Life admin", sentence: "Add a registration number under Your cars, and its tax and MOT dates go into Life admin." },
  },
});
