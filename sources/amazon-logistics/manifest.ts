// Amazon as a carrier (its own deliveries), not the order import (sources/amazon/): tracking links, on amazon.co.uk for an owner in the United Kingdom. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "amazon-logistics",
  order: 20130,
  regions: "*",
  carrier: {
    name: "Amazon",
    aliases: /^amazon/,
    shape: /^TB[ACM]\d{9,15}$/,
    link: (n, country) => `https://track.amazon.${country === "GB" ? "co.uk" : "com"}/tracking/${encodeURIComponent(n)}`,
  },
});
