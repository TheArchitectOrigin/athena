// Run: npx tsx --test sources/ups/ups.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "1Z999AA10123456784",
  links: {
    "*": "https://www.ups.com/track?tracknum=1Z999AA10123456784",
  },
  alsoNamed: ["UPS Standard", "United Parcel Service"],
});
