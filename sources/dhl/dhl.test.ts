// Run: npx tsx --test sources/dhl/dhl.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "JJD0123456789",
  links: {
    GB: "https://www.dhl.com/gb-en/home/tracking.html?tracking-id=JJD0123456789&submit=1",
    DE: "https://www.dhl.com/global-en/home/tracking.html?tracking-id=JJD0123456789&submit=1",
    "*": "https://www.dhl.com/global-en/home/tracking.html?tracking-id=JJD0123456789&submit=1",
  },
  alsoNamed: ["DHL Parcel UK", "DHL Express"],
});
