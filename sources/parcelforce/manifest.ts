// Parcelforce: tracking links for its parcels. Parcelforce refuses automated visits, so the link follows its published format.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "parcelforce",
  order: 20040,
  regions: ["GB"],
  carrier: {
    name: "Parcelforce",
    aliases: /^parcel ?force/,
    link: (n) => `https://www.parcelforce.com/track-trace?trackNumber=${encodeURIComponent(n)}`,
  },
});
