// Bolt's ride receipts. Bolt Food sends from the same domain and isn't read.
import type { ReceiptParser } from "../../lib/receipts-kit";

const parser: ReceiptParser = {
  sender: (email, senders) => (/bolt food/i.test(email.subject) || /bolt food/i.test(email.from) ? null : (senders[0] ?? null)),
};
export default parser;
