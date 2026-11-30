-- Athena — every parcel an order has had (lib/trips.ts, lib/purchase-match.ts).
--
-- An order that ships in several parcels gets a tracking number per parcel.
-- The purchase keeps the latest in tracking_number; this keeps each one, so
-- a carrier's email about an earlier parcel still finds its order instead of
-- starting a new purchase.
--
-- Sealed under the data key: the tracking number, carrier and link, as on
-- purchases. The tracking number is matched by blind index (tracking_bidx).
-- Additive only. Mirrored at db/schema.sql.

CREATE TABLE IF NOT EXISTS purchase_parcels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  tracking_number TEXT NOT NULL DEFAULT '',
  tracking_bidx TEXT,
  carrier TEXT NOT NULL DEFAULT '',
  tracking_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchase_parcels_purchase_idx ON purchase_parcels (purchase_id);
CREATE INDEX IF NOT EXISTS purchase_parcels_tracking_idx ON purchase_parcels (tracking_bidx);
