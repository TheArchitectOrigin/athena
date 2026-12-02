// Run: npx tsx --test sources/dpd/dpd.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "1550 1234 5678 90",
  links: {
    "*": "https://track.dpd.co.uk/parcels/15501234567890",
  },
  alsoNamed: ["DPD Local"],
});
