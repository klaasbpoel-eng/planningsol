-- Security & performance hardening (points 1, 2, 3):
-- 1. Drop obsolete debug_productie_* functions, pin search_path on remaining functions,
--    and drop duplicate unique constraint/index on sql_sync_saved_queries.
-- 2. Add covering indexes for the 11 unindexed foreign keys.
-- 3. Restrict public USING (true) SELECT policies to TO authenticated.

-- 1a. Drop unused debug_productie_* helper functions
DROP FUNCTION IF EXISTS public.debug_productie_columns();
DROP FUNCTION IF EXISTS public.debug_productie_locaties();
DROP FUNCTION IF EXISTS public.debug_productie_monthly_2026();
DROP FUNCTION IF EXISTS public.debug_productie_monthly_js();
DROP FUNCTION IF EXISTS public.debug_productie_recent();
DROP FUNCTION IF EXISTS public.debug_productie_stats();
DROP FUNCTION IF EXISTS public.debug_productie_today();

-- 1b. Pin search_path on the remaining functions flagged by function_search_path_mutable
ALTER FUNCTION public.auto_setup_new_table_rls() SET search_path = public;
ALTER FUNCTION public.get_afname_summary() SET search_path = public;
ALTER FUNCTION public.get_voorraad_met_afname() SET search_path = public;
ALTER FUNCTION public.get_voorraad_summary() SET search_path = public;
ALTER FUNCTION public.set_route_planning_templates_updated_at() SET search_path = public;

-- 1c. Remove duplicate unique constraint/index on sql_sync_saved_queries
--     (keeps sql_sync_saved_queries_query_id_key)
ALTER TABLE public.sql_sync_saved_queries
  DROP CONSTRAINT IF EXISTS sql_sync_saved_queries_query_id_unique_key;

-- 2. Add covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS idx_customer_users_customer_id
  ON public.customer_users (customer_id);
CREATE INDEX IF NOT EXISTS idx_dry_ice_orders_parent_order_id
  ON public.dry_ice_orders (parent_order_id);
CREATE INDEX IF NOT EXISTS idx_employee_leave_balances_type_id
  ON public.employee_leave_balances (type_id);
CREATE INDEX IF NOT EXISTS idx_pgs_expansion_requests_gas_type_id
  ON public.pgs_expansion_requests (gas_type_id);
CREATE INDEX IF NOT EXISTS idx_pgs_expansion_requests_target_storage_place_id
  ON public.pgs_expansion_requests (target_storage_place_id);
CREATE INDEX IF NOT EXISTS idx_pgs_substances_gas_type_id
  ON public.pgs_substances (gas_type_id);
CREATE INDEX IF NOT EXISTS idx_profiles_approved_by
  ON public.profiles (approved_by);
CREATE INDEX IF NOT EXISTS idx_profiles_manager_id
  ON public.profiles (manager_id);
CREATE INDEX IF NOT EXISTS idx_tasks_type_id
  ON public.tasks (type_id);
CREATE INDEX IF NOT EXISTS idx_time_off_requests_type_id
  ON public.time_off_requests (type_id);
CREATE INDEX IF NOT EXISTS idx_toolbox_sections_toolbox_id
  ON public.toolbox_sections (toolbox_id);

-- 3. Convert TO public USING (true) SELECT policies to TO authenticated
DROP POLICY IF EXISTS "Authenticated users can view customer_locations" ON public.customer_locations;
CREATE POLICY "Authenticated users can view customer_locations"
  ON public.customer_locations
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Enable read access for all users" ON public.toolbox_sessions;
CREATE POLICY "Authenticated users can view toolbox_sessions"
  ON public.toolbox_sessions
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Enable read access for all users" ON public.toolbox_session_participants;
CREATE POLICY "Authenticated users can view toolbox_session_participants"
  ON public.toolbox_session_participants
  FOR SELECT
  TO authenticated
  USING (true);

-- voorraad already has TO authenticated SELECT policies ("Authenticated users can view voorraad" / "authenticated_read_voorraad")
DROP POLICY IF EXISTS "Enable read access for all users" ON public.voorraad;

NOTIFY pgrst, 'reload schema';
