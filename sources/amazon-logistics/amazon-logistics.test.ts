// Run: npx tsx --test sources/amazon-logistics/amazon-logistics.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "TBA123456789000",
  links: {
    GB: "https://track.amazon.co.uk/tracking/TBA123456789000",
    US: "https://track.amazon.com/tracking/TBA123456789000",
    "*": "https://track.amazon.com/tracking/TBA123456789000",
  },
  alsoNamed: ["Amazon Logistics"],
});
