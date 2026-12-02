// UPS: tracking links for its parcels. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "ups",
  order: 20110,
  regions: "*",
  carrier: {
    name: "UPS",
    aliases: /^ups\b|^united parcel/,
    shape: /^1Z[0-9A-Z]{16}$/,
    link: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}`,
  },
});
