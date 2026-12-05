-- Covering index for ultra-fast Index-Only Scans on Productie aggregations
CREATE INDEX IF NOT EXISTS idx_productie_datum_covering
  ON public."Productie" ("Datum", "Locatie", "Product")
  INCLUDE ("Aantal");

-- Optimize multi-year monthly totals RPC to use Datum range index-only scan (avoids 3s PostgREST statement_timeout)
CREATE OR REPLACE FUNCTION public.get_productie_yearly_monthly_totals(
  p_start_year integer DEFAULT 2017
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  FROM (
    SELECT
      EXTRACT(YEAR FROM ("Datum" AT TIME ZONE 'Europe/Amsterdam'))::integer AS jaar,
      EXTRACT(MONTH FROM ("Datum" AT TIME ZONE 'Europe/Amsterdam'))::integer AS maand,
      "Locatie" AS locatie,
      COALESCE(SUM("Aantal"), 0) AS totaal_aantal
    FROM public."Productie"
    WHERE "Datum" >= make_timestamptz(p_start_year, 1, 1, 0, 0, 0, 'Europe/Amsterdam')
    GROUP BY 1, 2, 3
    ORDER BY 1 DESC, 2 ASC
  ) t;
$$;

-- Daily-grouped Productie RPC for daily charts, heatmaps, and exact-day YTD location comparisons.
CREATE OR REPLACE FUNCTION public.get_productie_daily_agg(
  p_from date,
  p_to date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  FROM (
    SELECT
      to_char(("Datum" AT TIME ZONE 'Europe/Amsterdam')::date, 'YYYY-MM-DD') AS "Datum",
      "Locatie",
      "Product",
      COALESCE(SUM("Aantal"), 0) AS "Aantal",
      COUNT(*)::integer AS order_count
    FROM public."Productie"
    WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
    GROUP BY 1, 2, 3
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_productie_yearly_monthly_totals(integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_daily_agg(date, date) TO authenticated, anon;
