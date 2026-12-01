-- Athena — which source wrote a Life admin renewal, and whether it may push (lib/proactive/ Due soon).
--
-- source_id: the source's storage key (sources/<id>/manifest.ts, hyphens as underscores: "dvla", "dvsa_mot"),
-- so Due soon follows that source's switch in Settings → Notifications and uses its words. NULL: added by hand,
-- from email, or written before this column existed. A registry id chosen by code, never text from the owner or
-- a service, so it's stored plainly, like connectors.provider. The same pattern as sensitive_blobs.source.
--
-- notify: the renewal's own switch on its Life admin form. Off, Due soon says nothing about it; the morning
-- briefing still lists it on its remind days.
--
-- Additive only: nullable or defaulted, no rewrite of existing rows, no index (one row per renewal). Safe to
-- run twice. Mirrored at db/schema.sql.

ALTER TABLE assets ADD COLUMN IF NOT EXISTS source_id TEXT;
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_source_id_format;
ALTER TABLE assets ADD CONSTRAINT assets_source_id_format CHECK (source_id IS NULL OR source_id ~ '^[a-z_]{2,30}$');
ALTER TABLE assets ADD COLUMN IF NOT EXISTS notify BOOLEAN NOT NULL DEFAULT true;
