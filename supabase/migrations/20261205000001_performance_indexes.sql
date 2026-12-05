-- Performance optimization: drop unused Test table (132 MB), remove duplicate SyncID indexes,
-- add missing B-tree indexes on heavily scanned ERP & planning tables, and refresh planner stats.

-- 1. Drop unused 132 MB Test table
DROP TABLE IF EXISTS public."Test";

-- 2. Remove duplicate unique constraints/indexes on SyncID / query_id
ALTER TABLE public."Afname" DROP CONSTRAINT IF EXISTS "Afname_SyncID_unique_key";
DROP INDEX IF EXISTS public."Afname_SyncID_unique_key";

ALTER TABLE public."Productie" DROP CONSTRAINT IF EXISTS "Productie_SyncID_unique_key";
DROP INDEX IF EXISTS public."Productie_SyncID_unique_key";

ALTER TABLE public."Voorraad" DROP CONSTRAINT IF EXISTS "Voorraad_SyncID_unique_key";
DROP INDEX IF EXISTS public."Voorraad_SyncID_unique_key";

ALTER TABLE public.sql_sync_saved_queries DROP CONSTRAINT IF EXISTS sql_sync_saved_queries_query_id_unique_key;
DROP INDEX IF EXISTS public.sql_sync_saved_queries_query_id_unique_key;

-- 3. Add missing indexes on large ERP tables
CREATE INDEX IF NOT EXISTS idx_productie_jaar_locatie_datum
  ON public."Productie" ("Jaar", "Locatie", "Datum");
CREATE INDEX IF NOT EXISTS idx_productie_datum
  ON public."Productie" ("Datum" DESC);
CREATE INDEX IF NOT EXISTS idx_productie_klant
  ON public."Productie" ("Klant");

CREATE INDEX IF NOT EXISTS idx_afname_datum
  ON public."Afname" ("Datum" DESC);
CREATE INDEX IF NOT EXISTS idx_afname_locatie_datum
  ON public."Afname" ("Locatie", "Datum" DESC);
CREATE INDEX IF NOT EXISTS idx_afname_klant_datum
  ON public."Afname" ("Klant", "Datum" DESC);

CREATE INDEX IF NOT EXISTS idx_planning_ramses_datum
  ON public."PlanningRamses" ("Datum");
CREATE INDEX IF NOT EXISTS idx_planning_ramses_chauffeur
  ON public."PlanningRamses" ("Chauffeur");

CREATE INDEX IF NOT EXISTS idx_ramses_correcties_datum
  ON public."RamsesCorrecties" ("Datum" DESC);
CREATE INDEX IF NOT EXISTS idx_ramses_correcties_dt_dn
  ON public."RamsesCorrecties" ("DT_DN" DESC);

CREATE INDEX IF NOT EXISTS idx_voorraad_locatie
  ON public."Voorraad" ("Locatie");

-- 4. Add missing indexes on operational tables
CREATE INDEX IF NOT EXISTS idx_tasks_due_date
  ON public.tasks (due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status
  ON public.tasks (assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_tasks_series_id
  ON public.tasks (series_id);

CREATE INDEX IF NOT EXISTS idx_time_off_requests_status_start
  ON public.time_off_requests (status, start_date);
CREATE INDEX IF NOT EXISTS idx_time_off_requests_user_start
  ON public.time_off_requests (user_id, start_date);

-- 5. Refresh planner statistics
ANALYZE public."Productie";
ANALYZE public."Afname";
ANALYZE public."Voorraad";
ANALYZE public."PlanningRamses";
ANALYZE public."RamsesCorrecties";
ANALYZE public.tasks;
ANALYZE public.time_off_requests;
ANALYZE public.gas_cylinder_orders;
ANALYZE public.dry_ice_orders;
