-- Athena — map tiles become a service (Settings → Services): MapTiler and
-- Stadia Maps are sources whose key lives with every other source's settings
-- (netlify/lib/source-settings.ts).
--
-- A kept tile key is copied from the `maps-art` row into `source:maptiler` or
-- `source:stadia`. The key stays sealed as it was; the server opens it with its
-- old context once and seals it again for its new place. A key the map
-- service had refused is noted as the source's problem. The owner's map
-- service becomes Maps' pick, beside whatever the `services` row already
-- holds. The old row is left as it is: its TMDB key still lives there.
--
-- Data only: no table changes, so nothing to mirror in db/schema.sql. Safe to
-- run twice: a source row that's there is left alone, and Maps' pick is only
-- added when there's none.

INSERT INTO settings (key, value)
SELECT 'source:' || (value #>> '{tiles,provider}'),
       jsonb_build_object(
         'values', '{}'::jsonb,
         'secrets', jsonb_build_object('api_key', value #> '{tiles,key}'),
         'state', jsonb_strip_nulls(jsonb_build_object(
           'problem', CASE WHEN value #>> '{tiles,status}' = 'rejected' THEN 'bad_key' END,
           'refused_at', CASE WHEN value #>> '{tiles,status}' = 'rejected' THEN value #> '{tiles,checked_at}' END,
           'connected_at', value #> '{tiles,added_at}',
           'checked_at', value #> '{tiles,checked_at}'
         ))
       )
  FROM settings
 WHERE key = 'maps-art'
   AND value #>> '{tiles,provider}' IN ('maptiler', 'stadia')
   AND jsonb_typeof(value #> '{tiles,key}') = 'string' AND value #>> '{tiles,key}' <> ''
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings (key, value)
SELECT 'services', jsonb_build_object('map.tiles', jsonb_build_object('use', value #>> '{tiles,provider}'))
  FROM settings
 WHERE key = 'maps-art'
   AND value #>> '{tiles,provider}' IN ('maptiler', 'stadia')
   AND jsonb_typeof(value #> '{tiles,key}') = 'string' AND value #>> '{tiles,key}' <> ''
ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_at = now()
 WHERE NOT (settings.value ? 'map.tiles');
