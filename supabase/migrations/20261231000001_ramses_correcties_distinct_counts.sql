-- Upgrade get_ramses_correcties_distinct_values to return real counts (__count)
-- per distinct value and require authentication.
CREATE OR REPLACE FUNCTION public.get_ramses_correcties_distinct_values(
  p_column text,
  p_code_column text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_col_valid boolean;
  v_code_valid boolean := false;
  v_res jsonb;
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'RamsesCorrecties' AND column_name = p_column
  ) INTO v_col_valid;

  IF NOT v_col_valid THEN
    RAISE EXCEPTION 'Invalid column: %', p_column;
  END IF;

  IF p_code_column IS NOT NULL AND btrim(p_code_column) <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'RamsesCorrecties' AND column_name = p_code_column
    ) INTO v_code_valid;
  END IF;

  IF v_code_valid THEN
    EXECUTE format(
      'SELECT COALESCE(jsonb_agg(jsonb_build_object(%L, val, %L, code_val, ''__count'', cnt)), ''[]''::jsonb)
       FROM (
         SELECT %I::text AS val, MIN(%I::text) AS code_val, COUNT(*)::int AS cnt
         FROM public."RamsesCorrecties"
         WHERE %I IS NOT NULL AND btrim(%I::text) <> ''''
         GROUP BY %I::text
         ORDER BY COUNT(*) DESC, %I::text ASC
         LIMIT 2000
       ) t',
      p_column, p_code_column, p_column, p_code_column, p_column, p_column, p_column, p_column
    ) INTO v_res;
  ELSE
    EXECUTE format(
      'SELECT COALESCE(jsonb_agg(jsonb_build_object(%L, val, ''__count'', cnt)), ''[]''::jsonb)
       FROM (
         SELECT %I::text AS val, COUNT(*)::int AS cnt
         FROM public."RamsesCorrecties"
         WHERE %I IS NOT NULL AND btrim(%I::text) <> ''''
         GROUP BY %I::text
         ORDER BY COUNT(*) DESC, %I::text ASC
         LIMIT 2000
       ) t',
      p_column, p_column, p_column, p_column, p_column, p_column
    ) INTO v_res;
  END IF;

  RETURN COALESCE(v_res, '[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_ramses_correcties_distinct_values(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ramses_correcties_distinct_values(text, text) TO authenticated, service_role;
