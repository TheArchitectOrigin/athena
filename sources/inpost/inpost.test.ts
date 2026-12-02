// Run: npx tsx --test sources/inpost/inpost.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "JJD0002233573349",
  links: {
    "*": "https://inpost.co.uk/tracking/result?parcel_code=JJD0002233573349",
  },
  alsoNamed: ["Yodel"],
});
