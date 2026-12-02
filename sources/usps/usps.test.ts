// Run: npx tsx --test sources/usps/usps.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "9400 1000 0000 0000 0000 00",
  links: {
    "*": "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000",
  },
  alsoNamed: ["USPS Ground Advantage", "United States Postal Service", "U.S. Postal Service", "Priority Mail Express"],
});
