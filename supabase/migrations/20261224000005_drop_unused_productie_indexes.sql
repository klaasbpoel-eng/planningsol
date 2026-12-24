-- Remove strictly unused indexes on public."Productie" (idx_scan = 0, stats_reset IS NULL).
-- Together these account for 51 MB (56%) of Productie's 91 MB index footprint and add pure
-- write amplification & Disk IO on every sync batch without serving any query.

DROP INDEX IF EXISTS public.idx_productie_report_all_covering;
DROP INDEX IF EXISTS public.idx_productie_datum_desc_id;
