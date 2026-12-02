// FedEx: tracking links for its parcels. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "fedex",
  order: 20120,
  regions: "*",
  carrier: {
    name: "FedEx",
    aliases: /^fed ?ex/,
    link: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}`,
  },
});
