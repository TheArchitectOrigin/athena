// Run: npx tsx --test sources/royal-mail/royal-mail.test.ts
import { carrierContract } from "../../lib/capabilities/parcels.test-kit";
import manifest from "./manifest";

carrierContract(manifest, {
  number: "AB 1234 5678 9GB",
  links: {
    "*": "https://www.royalmail.com/track-your-item#/tracking-results/AB123456789GB",
  },
  alsoNamed: ["Royal Mail Tracked 24", "royalmail", "RM Signed For"],
});
