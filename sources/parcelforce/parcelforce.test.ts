// Run: npx tsx --test sources/parcelforce/parcelforce.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "pb1234567",
  links: {
    "*": "https://www.parcelforce.com/track-trace?trackNumber=PB1234567",
  },
  alsoNamed: ["ParcelForce Worldwide"],
});
