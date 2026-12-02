// Run: npx tsx --test sources/fedex/fedex.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "123456789012",
  links: {
    "*": "https://www.fedex.com/fedextrack/?trknbr=123456789012",
  },
  alsoNamed: ["Fed Ex"],
});
