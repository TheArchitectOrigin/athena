-- Athena — work from any source (lib/capabilities/work.ts).
--
-- work_items.source allowed only 'linear' and 'github'. Every source that
-- provides `work` now stores its issues and pull requests under its own
-- storage key (lib/sources/types.ts storageKeyOf: the provider id with
-- hyphens as underscores), so the check takes any key of that form instead.
-- Rows already stored ('linear', 'github') fit it, and code that writes only
-- those two keeps working.
--
-- Mirrored at db/schema.sql. Safe to run twice.

ALTER TABLE work_items DROP CONSTRAINT IF EXISTS work_items_source_check;
ALTER TABLE work_items ADD CONSTRAINT work_items_source_check CHECK (source ~ '^[a-z_]{2,30}$');
