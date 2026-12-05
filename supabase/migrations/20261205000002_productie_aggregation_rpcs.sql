-- Server-side PostgreSQL aggregation RPCs for Productie reports.
-- Replaces downloading 30,000–162,000 raw rows into the browser with compact JSONB summaries.

-- 1. Yearly monthly totals for CumulativeYearChart (all years in 1 call, ~240 rows instead of 162,000+)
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
    WHERE "Jaar" >= p_start_year
      AND "Datum" IS NOT NULL
    GROUP BY 1, 2, 3
    ORDER BY 1 DESC, 2 ASC
  ) t;
$$;

-- 2. Monthly-grouped period summary for YearlyReport & YoYInsights (1 call instead of 35+ paginated calls)
CREATE OR REPLACE FUNCTION public.get_productie_period_agg(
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
      to_char(date_trunc('month', "Datum" AT TIME ZONE 'Europe/Amsterdam'), 'YYYY-MM-01') AS "Datum",
      "Locatie",
      "Product",
      "Capaciteit",
      "Klant",
      COALESCE(SUM("Aantal"), 0) AS "Aantal",
      COUNT(*)::integer AS order_count
    FROM public."Productie"
    WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
    GROUP BY 1, 2, 3, 4, 5
  ) t;
$$;

-- 3. Customer-level period summary for CustomerSegmentation (1 call instead of sequential paging)
CREATE OR REPLACE FUNCTION public.get_productie_customer_segments_agg(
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
      COALESCE(NULLIF(TRIM("Klant"), ''), 'Onbekend') AS klant,
      "Locatie" AS locatie,
      "Product" AS product,
      COALESCE(SUM("Aantal"), 0) AS totaal_aantal,
      COUNT(*)::integer AS order_count,
      MIN(("Datum" AT TIME ZONE 'Europe/Amsterdam')::date)::text AS first_order_date,
      MAX(("Datum" AT TIME ZONE 'Europe/Amsterdam')::date)::text AS last_order_date
    FROM public."Productie"
    WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
    GROUP BY 1, 2, 3
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_productie_yearly_monthly_totals(integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_period_agg(date, date) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_customer_segments_agg(date, date) TO authenticated, anon;
