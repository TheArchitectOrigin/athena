// Evri (once Hermes): tracking links for its parcels. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "evri",
  order: 20030,
  regions: ["GB"],
  carrier: {
    name: "Evri",
    aliases: /^evri|^hermes/,
    shape: /^H[0-9A-Z]{15}$/,
    link: (n) => `https://www.evri.com/track/parcel/${encodeURIComponent(n)}`,
  },
});
