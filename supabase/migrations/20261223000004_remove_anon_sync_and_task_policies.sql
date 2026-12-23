-- Remove anon full-access and read policies now that SOL SQL Sync uses service_role
-- (Each synced table retains service_role_all_* and authenticated_read_*.)

-- 1. ERP / synced read-only tables in the app
DROP POLICY IF EXISTS "anon_read_Afname" ON public."Afname";
DROP POLICY IF EXISTS "sync_write_Afname" ON public."Afname";

DROP POLICY IF EXISTS "anon_read_PlanningRamses" ON public."PlanningRamses";
DROP POLICY IF EXISTS "sync_write_PlanningRamses" ON public."PlanningRamses";

DROP POLICY IF EXISTS "anon_read_Productie" ON public."Productie";
DROP POLICY IF EXISTS "sync_write_Productie" ON public."Productie";

DROP POLICY IF EXISTS "anon_read_RamsesCorrecties" ON public."RamsesCorrecties";
DROP POLICY IF EXISTS "sync_write_RamsesCorrecties" ON public."RamsesCorrecties";

DROP POLICY IF EXISTS "anon_read_Voorraad" ON public."Voorraad";
DROP POLICY IF EXISTS "sync_write_Voorraad" ON public."Voorraad";

DROP POLICY IF EXISTS "anon_read_Voorraad_Gemeente" ON public."Voorraad_Gemeente";
DROP POLICY IF EXISTS "sync_write_Voorraad_Gemeente" ON public."Voorraad_Gemeente";

DROP POLICY IF EXISTS "anon_read_Voorraad_Gemeente_Cilinders" ON public."Voorraad_Gemeente_Cilinders";
DROP POLICY IF EXISTS "sync_write_Voorraad_Gemeente_Cilinders" ON public."Voorraad_Gemeente_Cilinders";

DROP POLICY IF EXISTS "anon_read_Voorraad_Gemeente_Cilinders_Medisch" ON public."Voorraad_Gemeente_Cilinders_Medisch";
DROP POLICY IF EXISTS "sync_write_Voorraad_Gemeente_Cilinders_Medisch" ON public."Voorraad_Gemeente_Cilinders_Medisch";

-- 2. sql_sync_saved_queries: service_role full access, authenticated read, admins manage
DROP POLICY IF EXISTS "anon_read_sql_sync_saved_queries" ON public.sql_sync_saved_queries;
DROP POLICY IF EXISTS "sync_write_sql_sync_saved_queries" ON public.sql_sync_saved_queries;
DROP POLICY IF EXISTS "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries;
CREATE POLICY "Admins can manage sql_sync_saved_queries"
  ON public.sql_sync_saved_queries
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. sql_sync_tasks: remove anon and broad authenticated ALL policies (admins keep management)
DROP POLICY IF EXISTS "Enable all for anon" ON public.sql_sync_tasks;
DROP POLICY IF EXISTS "Enable all for authenticated" ON public.sql_sync_tasks;

-- 4. tasks: remove all anonymous policies (authenticated policies remain intact)
DROP POLICY IF EXISTS "Anonymous users can delete tasks" ON public.tasks;
DROP POLICY IF EXISTS "Anonymous users can insert tasks" ON public.tasks;
DROP POLICY IF EXISTS "Anonymous users can read tasks" ON public.tasks;
DROP POLICY IF EXISTS "Anonymous users can update tasks" ON public.tasks;

NOTIFY pgrst, 'reload schema';
