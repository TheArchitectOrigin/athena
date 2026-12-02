// Bolt: ride receipts, read from the owner's email. No account.
import { defineReceiptSource } from "../../lib/receipts-kit";
import parse from "./receipts";

export default defineReceiptSource({
  id: "bolt",
  label: "Bolt",
  order: 30_110,
  regions: "*",
  receipts: { senders: [{ from: "bolt.eu", kind: "ride", name: "Bolt" }], parse },
});
