// Run: npx tsx --test sources/evri/evri.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "H00A1A0012345678",
  links: {
    "*": "https://www.evri.com/track/parcel/H00A1A0012345678",
  },
  alsoNamed: ["Hermes"],
});
