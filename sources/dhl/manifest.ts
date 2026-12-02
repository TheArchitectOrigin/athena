// DHL: tracking links for its parcels, on its UK page for an owner in the United Kingdom. DHL refuses automated visits, so the link follows its published format.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "dhl",
  order: 20100,
  regions: "*",
  carrier: {
    name: "DHL",
    aliases: /^dhl/,
    shape: /^JJD\d{10,20}$/,
    link: (n, country) => `https://www.dhl.com/${country === "GB" ? "gb-en" : "global-en"}/home/tracking.html?tracking-id=${encodeURIComponent(n)}&submit=1`,
  },
});
