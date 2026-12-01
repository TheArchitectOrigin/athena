-- Athena — documents to any provider (lib/capabilities/documents.ts).
--
-- document_exports.provider allowed only 'google-docs' and 'notion'. Every
-- source that provides `documents` now records what it made under its own
-- provider id, so the check takes any provider id instead: lower case
-- letters, digits and hyphens, starting with a letter, as source folders are
-- named. Rows already stored fit it, and code that writes only the two old
-- ids keeps working.
--
-- Mirrored at db/schema.sql. Safe to run twice.

ALTER TABLE document_exports DROP CONSTRAINT IF EXISTS document_exports_provider_check;
ALTER TABLE document_exports ADD CONSTRAINT document_exports_provider_check CHECK (provider ~ '^[a-z][a-z0-9-]{1,39}$');
