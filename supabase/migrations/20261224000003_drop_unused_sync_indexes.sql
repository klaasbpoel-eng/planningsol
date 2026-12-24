-- Remove strictly unused (idx_scan = 0, stats never reset) non-constraint indexes
-- on Productie and Afname to reduce write amplification and Disk IO during syncs.

DROP INDEX IF EXISTS public.idx_productie_jaar_datum_id;
DROP INDEX IF EXISTS public.idx_afname_klant_datum;
DROP INDEX IF EXISTS public.idx_afname_locatie_datum;
