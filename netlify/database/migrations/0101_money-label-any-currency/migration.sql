-- Athena — a money or home label never carries an amount, in any currency (lib/capabilities/transactions.ts).
--
-- 0035 refused a label with £, $ or € or a figure like 12.34. A bank in any
-- country now provides `transactions`, so the check refuses an amount in any
-- currency: any currency sign (the Unicode currency block and the signs
-- outside it), a figure with a decimal point or comma, an ISO 4217 code
-- beside a number ("EUR 12", "1200 JPY"), and a currency written as a word
-- beside a number ("120 kr", "zł 40", "1200 yen"). Labels Athena writes are
-- "Money · 2026-11-06 · Monzo", "Home · …", "recurring", "tariff" and
-- "readings": a day and a name, which all pass.
--
-- Mirrored at db/schema.sql. Safe to run twice.

ALTER TABLE sensitive_blobs DROP CONSTRAINT IF EXISTS sensitive_blobs_money_sealed;
ALTER TABLE sensitive_blobs ADD CONSTRAINT sensitive_blobs_money_sealed
  CHECK (domain NOT IN ('money', 'home') OR (
    day IS NOT NULL AND source ~ '^[a-z_]{2,30}$' AND ciphertext LIKE 'enc:v1:%'
    AND label !~ '[0-9][.,][0-9]'
    AND label !~ '[$£€¥¢¤฿₠-⃀﷼]'
    AND label !~ '\m[A-Z]{3}\s*[0-9]|[0-9]\s*[A-Z]{3}\M'
    AND label !~* '[0-9]\s*(kr|zł|ft|kč|lei|yen|yuan|rupees?|euros?|pounds?|dollars?|pence|cents?)\M'
    AND label !~* '\m(kr|zł|ft|kč|lei|rp|rm|rs)\s*[0-9]'
  ));
