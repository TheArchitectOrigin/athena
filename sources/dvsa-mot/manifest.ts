// DVSA's MOT History: each MOT test, its mileage and advisories, from a client the owner registers (lib/car-sync.ts). A GB vehicle register (lib/capabilities/vehicle.ts): ./api.ts.
import { defineSource } from "../../lib/sources/types";
import { UK_PLATE } from "../_shared/uk-car/plate";

const REGISTER_URL = "https://submit.forms.service.gov.uk/form/2382/register-for-mot-history-api/7519";

export default defineSource({
  id: "dvsa-mot",
  label: "DVSA MOT history",
  tagline: "MOT results, mileage and advisories",
  icon: "car",
  category: "travel",
  order: 810,
  regions: ["GB"],
  hosts: ["history.mot.api.gov.uk", "login.microsoftonline.com"],
  aliases: ["car", "vehicle", "mot", "mot history", "advisories", "mileage", "dvsa", "registration"],
  url: "https://history.mot.api.gov.uk",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["vehicle"] }],
  capabilities: { vehicle: { country: "GB", name: "DVSA", plate: UK_PLATE, tests: true } },
  dues: {
    inspection: { label: "MOT", remind: [30, 7, 0], prompt: "Help me book an MOT for the {label}" },
  },
  scope: "",
  readTools: [],
  recipes: [],
  // DVSA's token URL is Microsoft Entra's, for DVSA's tenant, so the client secret goes nowhere else.
  clientCredentials: {
    hint: "https://login.microsoftonline.com/…/oauth2/v2.0/token",
    tokenUrl: "^https://login\\.microsoftonline\\.com/[A-Za-z0-9.-]{1,80}/oauth2/v2\\.0/token$",
    wrong: "Paste the token URL from DVSA's email. It starts https://login.microsoftonline.com/",
    together: "Paste all four from DVSA's email: client ID, client secret, API key and token URL",
  },
  setup: {
    minutes: 5,
    steps: [
      { title: "Register for the MOT History API", sub: "It's free. DVSA asks for your name, email and postal address, and can take up to 5 working days to reply.", open: REGISTER_URL },
      { title: "Open DVSA's email", sub: "It has four things you need: a client ID, a client secret, an API key and a token URL." },
    ],
    paste: { title: "Paste all four here", sub: "Athena checks them without sending a registration." },
  },
  help: "Once a day, Athena sends DVSA the registration numbers you add and gets back each MOT test: pass or fail, the mileage, and any advisories. It's optional: without it, the MOT date still comes from DVLA. Nothing else is sent.",
  live: {
    meta: "MOT history and advisories",
    foot: "Athena sends DVSA only the registration numbers you add.",
    added: { title: "MOT history in Life admin", sentence: "Add a registration number under Your cars, and its MOT history shows in Life admin." },
  },
  app: { noMark: true },
});
