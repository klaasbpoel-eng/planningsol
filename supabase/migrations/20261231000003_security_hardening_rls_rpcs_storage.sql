-- ============================================================================
-- Security Hardening Migration — SOL_Planning
-- 1. Revoke all anonymous (PUBLIC / anon) access on tables, views, sequences & functions
-- 2. Harden SECURITY DEFINER functions (prevent RLS-bypass, enumeration & unapproved access)
-- 3. Convert {public} RLS policies to {authenticated} and enforce is_user_approved()
-- 4. Restrict write policies on tasks, routes, toolbox sessions & Storage buckets
-- ============================================================================

-- 1. Default privileges & broad anon revocation
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon;

-- 2. Harden core role/approval helper functions (prevent horizontal UUID enumeration)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'admin'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_user_approved()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_approved FROM public.profiles WHERE user_id = (SELECT auth.uid()) LIMIT 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    WHEN (SELECT auth.uid()) IS NULL OR _user_id = (SELECT auth.uid()) OR public.is_admin() THEN
      EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = _user_id
          AND role = _role
      )
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.has_elevated_role(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    WHEN (SELECT auth.uid()) IS NULL OR _user_id = (SELECT auth.uid()) OR public.is_admin() THEN
      EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = _user_id
          AND role IN ('admin'::public.app_role, 'supervisor'::public.app_role, 'operator'::public.app_role)
      )
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND _user_id IS DISTINCT FROM (SELECT auth.uid()) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(
    (SELECT role::text FROM public.user_roles WHERE user_id = _user_id LIMIT 1),
    'user'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_production_location(_user_id uuid)
RETURNS public.production_location
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loc public.production_location;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND _user_id IS DISTINCT FROM (SELECT auth.uid()) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT p.production_location INTO v_loc
  FROM public.profiles p
  WHERE p.user_id = _user_id
  LIMIT 1;

  RETURN v_loc;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_customer_id_for_user(_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cid uuid;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND _user_id IS DISTINCT FROM (SELECT auth.uid()) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT customer_id INTO v_cid
  FROM public.customer_users
  WHERE user_id = _user_id
  LIMIT 1;

  RETURN v_cid;
END;
$$;

-- 3. Close P-01 critical RLS-bypass functions (setup_table_read_policy, restore_erp_table_policies, auto_setup_new_table_rls, ensure_sync_table)
CREATE OR REPLACE FUNCTION public.auto_setup_new_table_rls()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  obj record;
BEGIN
  FOR obj IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag = 'CREATE TABLE'
      AND schema_name = 'public'
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', obj.object_identity);
      IF obj.object_name <> 'sql_sync_saved_queries' THEN
        EXECUTE format(
          'CREATE POLICY %I ON %s FOR SELECT TO authenticated USING (public.is_user_approved())',
          'authenticated_read_' || obj.object_name,
          obj.object_identity
        );
      END IF;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN others THEN NULL;
    END;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.setup_table_read_policy(p_schema text, p_table text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  allowed_tables constant text[] := ARRAY[
    'Voorraad', 'Afname', 'Productie', 'PlanningRamses', 'RamsesCorrecties',
    'Voorraad_Gemeente', 'Voorraad_Gemeente_Cilinders', 'Voorraad_Gemeente_Cilinders_Medisch'
  ];
  full_id  text := format('%I.%I', p_schema, p_table);
  pol_name text := 'authenticated_read_' || p_table;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Alleen beheerders mogen tabelpolicies herstellen' USING ERRCODE = '42501';
  END IF;

  IF p_schema <> 'public' OR NOT (p_table = ANY(allowed_tables)) THEN
    RAISE EXCEPTION 'Tabel %.% staat niet op de ERP-allowlist', p_schema, p_table USING ERRCODE = '42501';
  END IF;

  EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon', full_id);
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', full_id);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol_name, full_id);
  EXECUTE format(
    'CREATE POLICY %I ON %s FOR SELECT TO authenticated USING (public.is_user_approved())',
    pol_name, full_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_erp_table_policies()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  erp_tables text[] := ARRAY['Voorraad', 'Afname'];
  tbl    text;
  result text := '';
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Alleen beheerders mogen ERP-policies herstellen' USING ERRCODE = '42501';
  END IF;

  FOREACH tbl IN ARRAY erp_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      PERFORM public.setup_table_read_policy('public', tbl);
      result := result || tbl || ': OK' || E'\n';
    ELSE
      result := result || tbl || ': tabel niet gevonden' || E'\n';
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_sync_table(
  p_table_name text,
  p_columns jsonb,
  p_primary_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  col_item jsonb;
  col_name text;
  col_type text;
  pg_type text;
  has_id_col boolean := false;
  has_created_at_col boolean := false;
  col_defs text := '';
  pk_cols text[];
  pk_col text;
  quoted_pks text := '';
  constraint_name text;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_table_name IS NULL OR btrim(p_table_name) = '' THEN
    RAISE EXCEPTION 'Table name cannot be empty';
  END IF;

  FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
  LOOP
    col_name := btrim(col_item->>'name');
    IF lower(col_name) = 'id' THEN has_id_col := true; END IF;
    IF lower(col_name) = 'created_at' THEN has_created_at_col := true; END IF;
  END LOOP;

  IF NOT has_id_col THEN
    col_defs := 'id UUID DEFAULT gen_random_uuid() PRIMARY KEY';
  END IF;

  FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
  LOOP
    col_name := btrim(col_item->>'name');
    col_type := lower(COALESCE(col_item->>'type', 'string'));
    pg_type := CASE
      WHEN col_type IN ('integer', 'int') THEN 'INTEGER'
      WHEN col_type IN ('bigint', 'float', 'number', 'decimal', 'numeric') THEN 'NUMERIC'
      WHEN col_type IN ('boolean', 'bool', 'bit') THEN 'BOOLEAN'
      WHEN col_type IN ('date', 'datetime', 'timestamp') THEN 'TIMESTAMP WITH TIME ZONE'
      WHEN col_type IN ('object', 'json', 'jsonb') THEN 'JSONB'
      WHEN col_type = 'uuid' THEN 'UUID'
      ELSE 'TEXT'
    END;
    IF col_defs <> '' THEN col_defs := col_defs || ', '; END IF;
    col_defs := col_defs || format('%I %s', col_name, pg_type);
  END LOOP;

  IF NOT has_created_at_col THEN
    IF col_defs <> '' THEN col_defs := col_defs || ', '; END IF;
    col_defs := col_defs || 'created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE(''utc''::text, NOW())';
  END IF;

  EXECUTE format('CREATE TABLE IF NOT EXISTS public.%I (%s)', p_table_name, col_defs);

  FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
  LOOP
    col_name := btrim(col_item->>'name');
    col_type := lower(COALESCE(col_item->>'type', 'string'));
    pg_type := CASE
      WHEN col_type IN ('integer', 'int') THEN 'INTEGER'
      WHEN col_type IN ('bigint', 'float', 'number', 'decimal', 'numeric') THEN 'NUMERIC'
      WHEN col_type IN ('boolean', 'bool', 'bit') THEN 'BOOLEAN'
      WHEN col_type IN ('date', 'datetime', 'timestamp') THEN 'TIMESTAMP WITH TIME ZONE'
      WHEN col_type IN ('object', 'json', 'jsonb') THEN 'JSONB'
      WHEN col_type = 'uuid' THEN 'UUID'
      ELSE 'TEXT'
    END;
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS %I %s', p_table_name, col_name, pg_type);
    EXCEPTION WHEN others THEN NULL;
    END;
  END LOOP;

  IF p_primary_key IS NOT NULL AND btrim(p_primary_key) <> '' THEN
    pk_cols := string_to_array(p_primary_key, ',');
    FOREACH pk_col IN ARRAY pk_cols
    LOOP
      pk_col := btrim(pk_col);
      IF pk_col <> '' THEN
        IF quoted_pks <> '' THEN quoted_pks := quoted_pks || ', '; END IF;
        quoted_pks := quoted_pks || format('%I', pk_col);
      END IF;
    END LOOP;

    IF quoted_pks <> '' THEN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = format('public.%I', p_table_name)::regclass
          AND c.contype IN ('u', 'p')
          AND pg_get_constraintdef(c.oid) = format('UNIQUE (%s)', quoted_pks)
      ) THEN
        constraint_name := left(p_table_name || '_' || replace(replace(btrim(p_primary_key), ',', '_'), ' ', '') || '_key', 63);
        BEGIN
          EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (%s)', p_table_name, constraint_name, quoted_pks);
        EXCEPTION WHEN duplicate_table OR duplicate_object OR others THEN NULL;
        END;
      END IF;
    END IF;
  END IF;

  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', p_table_name);
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM authenticated', p_table_name);
  EXECUTE format('GRANT ALL ON TABLE public.%I TO postgres, service_role', p_table_name);
  EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', p_table_name);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', p_table_name);

  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'anon_read_' || p_table_name, p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'sync_write_' || p_table_name, p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'authenticated_read_' || p_table_name, p_table_name);

  IF p_table_name = 'sql_sync_saved_queries' THEN
    EXECUTE 'DROP POLICY IF EXISTS "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries';
    EXECUTE 'CREATE POLICY "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())';
  ELSE
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_user_approved())',
      'authenticated_read_' || p_table_name,
      p_table_name
    );
  END IF;

  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'service_role_all_' || p_table_name, p_table_name);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', 'service_role_all_' || p_table_name, p_table_name);

  NOTIFY pgrst, 'reload schema';
  RETURN jsonb_build_object('success', true, 'table', p_table_name);
END;
$func$;

-- 4. Switch RPCs that read RLS-protected public tables to SECURITY INVOKER, and enforce approval on SECURITY DEFINER aggregators
ALTER FUNCTION public.get_afname_for_fill_plan(date) SECURITY INVOKER;
ALTER FUNCTION public.get_voorraad_signature() SECURITY INVOKER;
ALTER FUNCTION public.get_ramses_correcties_distinct_values(text, text) SECURITY INVOKER;

CREATE OR REPLACE FUNCTION public.get_distinct_gas_type_ids_by_location(p_location text)
RETURNS TABLE(gas_type_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT gco.gas_type_id
  FROM public.gas_cylinder_orders gco
  WHERE ((SELECT auth.uid()) IS NULL OR public.is_user_approved())
    AND gco.location::text = p_location
    AND gco.gas_type_id IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.get_fill_plan_agg(p_since date, p_today date DEFAULT NULL::date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private_agg'
SET work_mem = '32MB'
SET statement_timeout = '25s'
AS $function$
DECLARE
  v_today date := COALESCE(p_today, (NOW() AT TIME ZONE 'Europe/Amsterdam')::date);
  v_cache_key text := p_since::text || '|' || v_today::text;
  v_afname_ver text;
  v_pkg_ver text;
  v_version text;
  v_cached jsonb;
  v_payload jsonb;
  v_voorraad_sig text;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_user_approved() THEN
    RAISE EXCEPTION 'Account wacht nog op goedkeuring' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(created_at::text, '') || '|' || COALESCE("Datum"::text, '')
  INTO v_afname_ver
  FROM public."Afname"
  WHERE "Datum" IS NOT NULL
  ORDER BY created_at DESC NULLS LAST
  LIMIT 1;

  SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*)::text
  INTO v_pkg_ver
  FROM public.gas_packages;

  v_version := COALESCE(v_afname_ver, 'empty') || '#' || COALESCE(v_pkg_ver, '0');
  v_voorraad_sig := public.get_voorraad_signature();

  SELECT payload INTO v_cached
  FROM private_agg.fill_plan_agg_cache
  WHERE cache_key = v_cache_key AND afname_version = v_version;

  IF v_cached IS NOT NULL THEN
    RETURN v_cached || jsonb_build_object('voorraadSignature', v_voorraad_sig);
  END IF;

  v_payload := private_agg.compute_fill_plan_agg_uncached(p_since, v_today);

  DELETE FROM private_agg.fill_plan_agg_cache WHERE computed_at < now() - INTERVAL '2 days';
  INSERT INTO private_agg.fill_plan_agg_cache (cache_key, afname_version, payload, computed_at)
  VALUES (v_cache_key, v_version, v_payload, now())
  ON CONFLICT (cache_key) DO UPDATE
    SET afname_version = EXCLUDED.afname_version,
        payload = EXCLUDED.payload,
        computed_at = EXCLUDED.computed_at;

  RETURN v_payload || jsonb_build_object('voorraadSignature', v_voorraad_sig);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_daily_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'private_agg'
SET statement_timeout = '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      to_char(dag, 'YYYY-MM-DD') AS "Datum",
      locatie AS "Locatie",
      product AS "Product",
      druk AS "Druk",
      totaal_aantal AS "Aantal",
      order_count
    FROM private_agg.productie_daily_summary
    WHERE ((SELECT auth.uid()) IS NULL OR public.is_user_approved())
      AND dag >= p_from AND dag <= p_to
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_yearly_monthly_totals(p_start_year integer DEFAULT 2017)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'private_agg'
SET statement_timeout = '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      EXTRACT(YEAR FROM maand_start)::integer AS jaar,
      EXTRACT(MONTH FROM maand_start)::integer AS maand,
      locatie,
      product,
      druk,
      totaal_aantal
    FROM private_agg.productie_monthly_summary
    WHERE ((SELECT auth.uid()) IS NULL OR public.is_user_approved())
      AND maand_start >= make_date(p_start_year, 1, 1)
    ORDER BY 1 DESC, 2 ASC
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_period_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'private_agg'
SET statement_timeout = '25s'
AS $function$
DECLARE
  v_full_start date;
  v_full_end date;
  v_res jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_user_approved() THEN
    RAISE EXCEPTION 'Account wacht nog op goedkeuring' USING ERRCODE = '42501';
  END IF;

  v_full_start := CASE
    WHEN p_from = date_trunc('month', p_from)::date THEN p_from
    ELSE (date_trunc('month', p_from) + INTERVAL '1 month')::date
  END;
  v_full_end := CASE
    WHEN p_to = (date_trunc('month', p_to) + INTERVAL '1 month - 1 day')::date THEN date_trunc('month', p_to)::date
    ELSE (date_trunc('month', p_to) - INTERVAL '1 month')::date
  END;

  IF v_full_start <= v_full_end AND p_from = v_full_start AND p_to = (v_full_end + INTERVAL '1 month - 1 day')::date THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_res
    FROM (
      SELECT
        to_char(maand_start, 'YYYY-MM-01') AS "Datum",
        locatie AS "Locatie",
        product AS "Product",
        capaciteit AS "Capaciteit",
        klant AS "Klant",
        druk AS "Druk",
        totaal_aantal AS "Aantal",
        order_count
      FROM private_agg.productie_period_agg
      WHERE maand_start >= v_full_start AND maand_start <= v_full_end
    ) t;
    RETURN v_res;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_res
  FROM (
    SELECT
      to_char(maand_start, 'YYYY-MM-01') AS "Datum",
      locatie AS "Locatie",
      product AS "Product",
      capaciteit AS "Capaciteit",
      klant AS "Klant",
      druk AS "Druk",
      totaal_aantal AS "Aantal",
      order_count
    FROM private_agg.productie_period_agg
    WHERE v_full_start <= v_full_end AND maand_start >= v_full_start AND maand_start <= v_full_end

    UNION ALL

    SELECT
      to_char(date_trunc('month', p."Datum" AT TIME ZONE 'Europe/Amsterdam')::date, 'YYYY-MM-01') AS "Datum",
      p."Locatie" AS "Locatie",
      p."Product" AS "Product",
      p."Capaciteit" AS "Capaciteit",
      p."Klant" AS "Klant",
      COALESCE(
        p."Druk",
        CASE
          WHEN UPPER(COALESCE(p."Product", '')) LIKE '%VLOEIB%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%LIQUID%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%DROOGIJS%'
          THEN NULL
          WHEN UPPER(COALESCE(p."Product", '')) LIKE '%300B%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%300 BAR%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%300 B%'
          THEN 300
          ELSE 200
        END
      )::integer AS "Druk",
      COALESCE(SUM(p."Aantal"), 0) AS "Aantal",
      COUNT(*)::integer AS order_count
    FROM public."Productie" p
    WHERE (
      (v_full_start > v_full_end
        AND p."Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND p."Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam'))
      OR
      (v_full_start <= v_full_end AND p_from < v_full_start
        AND p."Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND p."Datum" < (v_full_start::timestamp AT TIME ZONE 'Europe/Amsterdam'))
      OR
      (v_full_start <= v_full_end AND p_to >= ((v_full_end + INTERVAL '1 month')::date)
        AND p."Datum" >= (((v_full_end + INTERVAL '1 month')::date)::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND p."Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam'))
    )
    GROUP BY 1, 2, 3, 4, 5, 6
  ) t;
  RETURN v_res;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_customer_segments_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'private_agg'
SET statement_timeout = '25s'
AS $function$
  WITH bounds AS (
    SELECT
      CASE
        WHEN p_from = date_trunc('month', p_from)::date THEN p_from
        ELSE (date_trunc('month', p_from) + INTERVAL '1 month')::date
      END AS full_start,
      CASE
        WHEN p_to = (date_trunc('month', p_to) + INTERVAL '1 month - 1 day')::date THEN date_trunc('month', p_to)::date
        ELSE (date_trunc('month', p_to) - INTERVAL '1 month')::date
      END AS full_end
  ),
  parts AS (
    SELECT
      COALESCE(NULLIF(TRIM(a.klant), ''), 'Onbekend') AS klant,
      a.locatie, a.product, a.druk, a.totaal_aantal, a.order_count, a.first_order_date, a.last_order_date
    FROM private_agg.productie_period_agg a
    CROSS JOIN bounds b
    WHERE ((SELECT auth.uid()) IS NULL OR public.is_user_approved())
      AND b.full_start <= b.full_end
      AND a.maand_start >= b.full_start
      AND a.maand_start <= b.full_end

    UNION ALL

    SELECT
      COALESCE(NULLIF(TRIM(p."Klant"), ''), 'Onbekend') AS klant,
      p."Locatie" AS locatie,
      p."Product" AS product,
      COALESCE(
        p."Druk",
        CASE
          WHEN UPPER(COALESCE(p."Product", '')) LIKE '%VLOEIB%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%LIQUID%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%DROOGIJS%'
          THEN NULL
          WHEN UPPER(COALESCE(p."Product", '')) LIKE '%300B%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%300 BAR%'
            OR UPPER(COALESCE(p."Product", '')) LIKE '%300 B%'
          THEN 300
          ELSE 200
        END
      )::integer AS druk,
      COALESCE(SUM(p."Aantal"), 0) AS totaal_aantal,
      COUNT(*)::integer AS order_count,
      MIN((p."Datum" AT TIME ZONE 'Europe/Amsterdam')::date) AS first_order_date,
      MAX((p."Datum" AT TIME ZONE 'Europe/Amsterdam')::date) AS last_order_date
    FROM public."Productie" p
    CROSS JOIN bounds b
    WHERE ((SELECT auth.uid()) IS NULL OR public.is_user_approved())
      AND (
        (b.full_start > b.full_end
          AND p."Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
          AND p."Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam'))
        OR
        (b.full_start <= b.full_end AND p_from < b.full_start
          AND p."Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
          AND p."Datum" < (b.full_start::timestamp AT TIME ZONE 'Europe/Amsterdam'))
        OR
        (b.full_start <= b.full_end AND p_to >= ((b.full_end + INTERVAL '1 month')::date)
          AND p."Datum" >= (((b.full_end + INTERVAL '1 month')::date)::timestamp AT TIME ZONE 'Europe/Amsterdam')
          AND p."Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam'))
      )
    GROUP BY 1, 2, 3, 4
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      klant, locatie, product, druk,
      COALESCE(SUM(totaal_aantal), 0) AS totaal_aantal,
      SUM(order_count)::integer AS order_count,
      MIN(first_order_date)::text AS first_order_date,
      MAX(last_order_date)::text AS last_order_date
    FROM parts
    GROUP BY 1, 2, 3, 4
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_sync_tables_health(p_tables text[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_tbl text;
  v_oid regclass;
  v_est bigint;
  v_has_datum boolean;
  v_has_created boolean;
  v_latest text;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Alleen beheerders mogen sync-status opvragen' USING ERRCODE = '42501';
  END IF;

  IF p_tables IS NULL THEN
    RETURN v_result;
  END IF;

  FOREACH v_tbl IN ARRAY p_tables LOOP
    v_oid := to_regclass(format('public.%I', v_tbl));
    IF v_oid IS NULL THEN
      v_result := v_result || jsonb_build_array(jsonb_build_object(
        'tableName', v_tbl, 'exists', false, 'rowCount', NULL, 'latestDate', NULL
      ));
      CONTINUE;
    END IF;

    SELECT GREATEST(0, reltuples::bigint) INTO v_est FROM pg_class WHERE oid = v_oid;

    SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'Datum'),
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'created_at')
    INTO v_has_datum, v_has_created;

    v_latest := NULL;
    IF v_has_datum THEN
      EXECUTE format('SELECT (t."Datum")::text AS dt FROM public.%I AS t ORDER BY t."Datum" DESC NULLS LAST LIMIT 1', v_tbl) INTO v_latest;
    END IF;
    IF v_latest IS NULL AND v_has_created THEN
      EXECUTE format('SELECT (t.created_at)::text AS dt FROM public.%I AS t ORDER BY t.created_at DESC NULLS LAST LIMIT 1', v_tbl) INTO v_latest;
    END IF;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'tableName', v_tbl, 'exists', true, 'rowCount', v_est, 'latestDate', v_latest
    ));
  END LOOP;

  RETURN v_result;
END;
$function$;

-- 5. Grant EXECUTE strictly to authenticated & service_role ONLY on required RPCs & RLS helpers
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.is_admin(),
  public.is_user_approved(),
  public.has_role(uuid, public.app_role),
  public.has_elevated_role(uuid),
  public.get_user_role(uuid),
  public.get_user_production_location(uuid),
  public.get_customer_id_for_user(uuid),
  public.admin_create_user_account(text, text, text, text, uuid, text, text, text),
  public.admin_reset_user_password(uuid, text),
  public.delete_employee_and_auth_user(uuid),
  public.bulk_delete_orders_by_year(integer, text),
  public.get_afname_for_fill_plan(date),
  public.get_voorraad_signature(),
  public.get_fill_plan_agg(date, date),
  public.get_ramses_correcties_distinct_values(text, text),
  public.get_distinct_gas_type_ids_by_location(text),
  public.get_productie_daily_agg(date, date),
  public.get_productie_period_agg(date, date),
  public.get_productie_yearly_monthly_totals(integer),
  public.get_productie_customer_segments_agg(date, date),
  public.get_sync_tables_health(text[]),
  public.get_customer_segments(integer, text, date, date, boolean),
  public.get_customer_totals_by_period(date, date, text),
  public.get_customer_totals_by_period(date, date, text, boolean),
  public.get_daily_production_by_period(date, date, text, boolean),
  public.get_daily_production_totals(integer, integer, text, boolean),
  public.get_dry_ice_efficiency_by_period(date, date, text),
  public.get_gas_category_distribution_by_period(date, date, text),
  public.get_gas_category_distribution_by_period(date, date, text, boolean),
  public.get_gas_type_distribution_by_period(date, date, text),
  public.get_gas_type_distribution_by_period(date, date, text, boolean),
  public.get_monthly_cylinder_totals_by_customer(integer, text),
  public.get_monthly_cylinder_totals_by_customer(integer, text, boolean),
  public.get_monthly_cylinder_totals_by_gas_type(integer, text),
  public.get_monthly_cylinder_totals_by_gas_type(integer, text, boolean),
  public.get_monthly_cylinder_totals_by_size(integer, text),
  public.get_monthly_cylinder_totals_by_size(integer, text, boolean),
  public.get_monthly_order_totals(integer, text, text, boolean),
  public.get_production_efficiency(integer, text, boolean),
  public.get_production_efficiency_by_period(date, date, text, boolean),
  public.get_yearly_totals_by_customer(integer, text),
  public.get_yearly_totals_by_customer(integer, text, boolean)
TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  public.ensure_sync_table(text, jsonb, text),
  public.setup_table_read_policy(text, text),
  public.restore_erp_table_policies(),
  public.own_role_allows(text)
TO service_role;

-- 6. Convert all {public} RLS policies in schema public to {authenticated}
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND roles = '{public}'
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I TO authenticated', pol.policyname, pol.tablename);
  END LOOP;
END;
$$;

-- 7. Enforce public.is_user_approved() on ERP & internal read policies (blocks unapproved self-signups)
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('Afname', 'authenticated_read_Afname'),
      ('PlanningRamses', 'authenticated_read_PlanningRamses'),
      ('PlanningRamsesPicks', 'Ingelogden zien pickstatus'),
      ('Productie', 'authenticated_read_Productie'),
      ('RamsesCorrecties', 'authenticated_read_RamsesCorrecties'),
      ('Voorraad', 'authenticated_read_Voorraad'),
      ('Voorraad_Gemeente', 'authenticated_read_Voorraad_Gemeente'),
      ('Voorraad_Gemeente_Cilinders', 'authenticated_read_Voorraad_Gemeente_Cilinders'),
      ('Voorraad_Gemeente_Cilinders_Medisch', 'authenticated_read_Voorraad_Gemeente_Cilinders_Medisch'),
      ('voorraad', 'Authenticated users can view voorraad'),
      ('app_settings', 'Authenticated users can view settings'),
      ('customer_locations', 'Authenticated users can view customer_locations'),
      ('gas_packages', 'Authenticated can view gas_packages'),
      ('stock_products', 'Authenticated can view stock products'),
      ('task_types', 'Authenticated users can view task types'),
      ('time_off_types', 'Authenticated users can view time off types'),
      ('time_off_requests', 'Authenticated users can view all time off requests')
    ) AS t(tbl, pol)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = rec.tbl AND policyname = rec.pol) THEN
      EXECUTE format('ALTER POLICY %I ON public.%I USING (public.is_user_approved())', rec.pol, rec.tbl);
    END IF;
  END LOOP;
END;
$$;

-- Active catalog items & published toolboxes: require approved account too
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cylinder_sizes' AND policyname = 'Authenticated users can view active cylinder sizes') THEN
    ALTER POLICY "Authenticated users can view active cylinder sizes" ON public.cylinder_sizes USING (public.is_user_approved() AND is_active = true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'dry_ice_packaging' AND policyname = 'Authenticated users can view active packaging') THEN
    ALTER POLICY "Authenticated users can view active packaging" ON public.dry_ice_packaging USING (public.is_user_approved() AND is_active = true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'dry_ice_product_types' AND policyname = 'Authenticated users can view active product types') THEN
    ALTER POLICY "Authenticated users can view active product types" ON public.dry_ice_product_types USING (public.is_user_approved() AND is_active = true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'gas_type_categories' AND policyname = 'Authenticated users can view active gas type categories') THEN
    ALTER POLICY "Authenticated users can view active gas type categories" ON public.gas_type_categories USING (public.is_user_approved() AND is_active = true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'gas_types' AND policyname = 'Authenticated users can view active gas types') THEN
    ALTER POLICY "Authenticated users can view active gas types" ON public.gas_types USING (public.is_user_approved() AND is_active = true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'toolboxes' AND policyname = 'Authenticated users can view published toolboxes') THEN
    ALTER POLICY "Authenticated users can view published toolboxes" ON public.toolboxes USING ((public.is_user_approved() AND status = 'published'::public.toolbox_status) OR public.is_admin());
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'toolbox_sections' AND policyname = 'Users can view sections of published toolboxes') THEN
    ALTER POLICY "Users can view sections of published toolboxes" ON public.toolbox_sections USING (
      public.is_user_approved() AND EXISTS (
        SELECT 1 FROM public.toolboxes t
        WHERE t.id = toolbox_sections.toolbox_id
          AND (t.status = 'published'::public.toolbox_status OR public.is_admin())
      )
    );
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Authenticated users can view approved profiles') THEN
    ALTER POLICY "Authenticated users can view approved profiles" ON public.profiles
      USING ((public.is_user_approved() AND is_approved = true) OR (user_id = (SELECT auth.uid())));
  END IF;
END;
$$;

-- 8. Restrict sql_sync_saved_queries SELECT strictly to admins & service_role
DROP POLICY IF EXISTS "authenticated_read_sql_sync_saved_queries" ON public.sql_sync_saved_queries;

-- 9. Tighten write policies on tasks, route planning, and toolbox sessions
DROP POLICY IF EXISTS "Users can view assigned or created tasks" ON public.tasks;
DROP POLICY IF EXISTS "Authenticated users can insert tasks" ON public.tasks;
DROP POLICY IF EXISTS "Authenticated users can update tasks" ON public.tasks;
DROP POLICY IF EXISTS "Authenticated users can delete tasks" ON public.tasks;

CREATE POLICY "Approved users view relevant tasks"
  ON public.tasks FOR SELECT TO authenticated
  USING (
    public.is_user_approved() AND (
      ((assigned_to IS NOT NULL) AND ((SELECT auth.uid()) = assigned_to))
      OR ((SELECT auth.uid()) = created_by)
      OR public.has_elevated_role((SELECT auth.uid()))
      OR public.is_admin()
    )
  );

CREATE POLICY "Approved users insert own tasks"
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (
    public.is_user_approved() AND (
      (created_by = (SELECT auth.uid()))
      OR public.is_admin()
    )
  );

CREATE POLICY "Approved users update relevant tasks"
  ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.is_user_approved() AND (
      ((SELECT auth.uid()) = assigned_to)
      OR ((SELECT auth.uid()) = created_by)
      OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)
      OR public.is_admin()
    )
  )
  WITH CHECK (
    public.is_user_approved() AND (
      ((SELECT auth.uid()) = assigned_to)
      OR ((SELECT auth.uid()) = created_by)
      OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)
      OR public.is_admin()
    )
  );

CREATE POLICY "Creators supervisors and admins delete tasks"
  ON public.tasks FOR DELETE TO authenticated
  USING (
    public.is_user_approved() AND (
      ((SELECT auth.uid()) = created_by)
      OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)
      OR public.is_admin()
    )
  );

-- Route planning tables: approved users read; elevated roles write
DROP POLICY IF EXISTS "auth_write" ON public.route_day_assignments;
CREATE POLICY "Approved users read route_day_assignments"
  ON public.route_day_assignments FOR SELECT TO authenticated
  USING (public.is_user_approved());
CREATE POLICY "Elevated roles manage route_day_assignments"
  ON public.route_day_assignments FOR ALL TO authenticated
  USING (public.is_user_approved() AND (public.has_elevated_role((SELECT auth.uid())) OR public.is_admin()))
  WITH CHECK (public.is_user_approved() AND (public.has_elevated_role((SELECT auth.uid())) OR public.is_admin()));

DROP POLICY IF EXISTS "Authenticated users can manage route planning templates" ON public.route_planning_templates;
CREATE POLICY "Approved users read route_planning_templates"
  ON public.route_planning_templates FOR SELECT TO authenticated
  USING (public.is_user_approved());
CREATE POLICY "Elevated roles manage route_planning_templates"
  ON public.route_planning_templates FOR ALL TO authenticated
  USING (public.is_user_approved() AND (public.has_elevated_role((SELECT auth.uid())) OR public.is_admin()))
  WITH CHECK (public.is_user_approved() AND (public.has_elevated_role((SELECT auth.uid())) OR public.is_admin()));

-- Toolbox sessions & participants: approved users read; supervisors/admins manage sessions, participants can sign off own or elevated manage
DROP POLICY IF EXISTS "Authenticated users can view toolbox_sessions" ON public.toolbox_sessions;
DROP POLICY IF EXISTS "Enable insert for authenticated users (admins/supervisors manag" ON public.toolbox_sessions;
DROP POLICY IF EXISTS "Enable update for authenticated users" ON public.toolbox_sessions;
DROP POLICY IF EXISTS "Enable delete for authenticated users" ON public.toolbox_sessions;

CREATE POLICY "Approved users view toolbox_sessions"
  ON public.toolbox_sessions FOR SELECT TO authenticated
  USING (public.is_user_approved());

CREATE POLICY "Supervisors and admins manage toolbox_sessions"
  ON public.toolbox_sessions FOR ALL TO authenticated
  USING (public.is_user_approved() AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)))
  WITH CHECK (public.is_user_approved() AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)));

DROP POLICY IF EXISTS "Authenticated users can view toolbox_session_participants" ON public.toolbox_session_participants;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.toolbox_session_participants;
DROP POLICY IF EXISTS "Enable update for authenticated users" ON public.toolbox_session_participants;
DROP POLICY IF EXISTS "Enable delete for authenticated users" ON public.toolbox_session_participants;

CREATE POLICY "Approved users view toolbox_session_participants"
  ON public.toolbox_session_participants FOR SELECT TO authenticated
  USING (public.is_user_approved());

CREATE POLICY "Supervisors and admins manage toolbox_session_participants"
  ON public.toolbox_session_participants FOR ALL TO authenticated
  USING (public.is_user_approved() AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)))
  WITH CHECK (public.is_user_approved() AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)));

-- 10. Storage hardening (toolbox-files MIME/size limits + write restricted to supervisors/admins)
UPDATE storage.buckets
SET file_size_limit = 52428800,
    allowed_mime_types = ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
      'video/mp4',
      'video/webm'
    ]
WHERE id = 'toolbox-files';

DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated update/delete" ON storage.objects;
DROP POLICY IF EXISTS "Supervisors and admins manage toolbox files" ON storage.objects;

CREATE POLICY "Supervisors and admins manage toolbox files"
  ON storage.objects FOR ALL TO authenticated
  USING (
    bucket_id = 'toolbox-files'
    AND public.is_user_approved()
    AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role))
  )
  WITH CHECK (
    bucket_id = 'toolbox-files'
    AND public.is_user_approved()
    AND (public.is_admin() OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role))
  );

DROP POLICY IF EXISTS "Read equipment checklist PDFs" ON storage.objects;
CREATE POLICY "Read equipment checklist PDFs"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'equipment-checklist-attachments'
    AND public.is_user_approved()
  );
