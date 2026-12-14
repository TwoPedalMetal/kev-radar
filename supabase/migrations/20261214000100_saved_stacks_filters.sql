-- KEV Radar migration 4: saved lists also remember the Radar's filters.
-- Run after 20261213000300_saved_stacks.sql, BY HAND in the Supabase SQL
-- Editor, BEFORE the site version that sends `filters` is deployed (until
-- then the site saves without filters; see public/js/saved-lists.mjs).
-- Safe to run again.
--
-- Adds one column: the sort order, the "added" window and the ransomware-only
-- switch. No new filter types, no free text. RLS and grants are unchanged:
-- owner-only policies and the table-level grants already cover a new column.
--
-- Shape of `filters` (all keys optional; the site writes all three):
--   { "sort": "newest" | "dueDate",
--     "addedDays": 0 | 30 | 90,          -- 0 = any time
--     "ransomwareOnly": true | false }
-- The browser writes this table directly, so the rules live here, not only in
-- front-end code. Keep them equal to public/js/saved-lists.mjs.
alter table public.saved_stacks
  add column if not exists filters jsonb not null default '{}'::jsonb;

-- Drop and re-add so a re-run picks up a changed rule.
alter table public.saved_stacks drop constraint if exists saved_stacks_filters_check;
alter table public.saved_stacks add constraint saved_stacks_filters_check check (
  -- an object, small (pg_column_size of the uncompressed jsonb, as in the
  -- size check on vendors and answers)
  jsonb_typeof(filters) = 'object'
  and pg_column_size(filters) < 256
  -- only the known keys
  and not jsonb_path_exists(
    filters,
    '$.keyvalue() ? (@.key != "sort" && @.key != "addedDays" && @.key != "ransomwareOnly")'
  )
  -- each value from its fixed set (a missing key is allowed; a JSON null or
  -- any other type or value is not)
  and (filters->'sort' is null
       or filters->'sort' in ('"newest"'::jsonb, '"dueDate"'::jsonb))
  and (filters->'addedDays' is null
       or filters->'addedDays' in ('0'::jsonb, '30'::jsonb, '90'::jsonb))
  and (filters->'ransomwareOnly' is null
       or filters->'ransomwareOnly' in ('true'::jsonb, 'false'::jsonb))
);

comment on column public.saved_stacks.filters is
  'Radar filters saved with the list: sort, addedDays (0/30/90), ransomwareOnly. Fixed keys and values only (no free text).';
