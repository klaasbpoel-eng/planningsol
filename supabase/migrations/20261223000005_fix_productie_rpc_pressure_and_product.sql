-- Fix report consistency across Productie aggregation RPCs:
-- 1. Keep Druk = NULL for liquid/cryogenic/dry-ice products instead of coercing them to 200 bar.
-- 2. Include "product" in get_productie_yearly_monthly_totals so CumulativeYearChart honors hideExternal/hideDigital.

CREATE OR REPLACE FUNCTION public.get_productie_period_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET statement_timeout TO '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      to_char(m.maand_start, 'YYYY-MM-01') AS "Datum",
      m."Locatie",
      m."Product",
      m."Capaciteit",
      m."Klant",
      m."Druk",
      m."Aantal",
      m.order_count
    FROM (
      SELECT
        date_trunc('month', "Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS maand_start,
        "Locatie",
        "Product",
        "Capaciteit",
        "Klant",
        COALESCE(
          "Druk",
          CASE
            WHEN UPPER(COALESCE("Product", '')) LIKE '%VLOEIB%'
              OR UPPER(COALESCE("Product", '')) LIKE '%LIQUID%'
              OR UPPER(COALESCE("Product", '')) LIKE '%DROOGIJS%'
            THEN NULL
            WHEN UPPER(COALESCE("Product", '')) LIKE '%300B%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 BAR%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 B%'
            THEN 300
            ELSE 200
          END
        )::integer AS "Druk",
        COALESCE(SUM("Aantal"), 0) AS "Aantal",
        COUNT(*)::integer AS order_count
      FROM public."Productie"
      WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
      GROUP BY 1, 2, 3, 4, 5, 6
    ) m
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_daily_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET statement_timeout TO '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      to_char(d.dag, 'YYYY-MM-DD') AS "Datum",
      d."Locatie",
      d."Product",
      d."Druk",
      d."Aantal",
      d.order_count
    FROM (
      SELECT
        ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS dag,
        "Locatie",
        "Product",
        COALESCE(
          "Druk",
          CASE
            WHEN UPPER(COALESCE("Product", '')) LIKE '%VLOEIB%'
              OR UPPER(COALESCE("Product", '')) LIKE '%LIQUID%'
              OR UPPER(COALESCE("Product", '')) LIKE '%DROOGIJS%'
            THEN NULL
            WHEN UPPER(COALESCE("Product", '')) LIKE '%300B%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 BAR%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 B%'
            THEN 300
            ELSE 200
          END
        )::integer AS "Druk",
        COALESCE(SUM("Aantal"), 0) AS "Aantal",
        COUNT(*)::integer AS order_count
      FROM public."Productie"
      WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
      GROUP BY 1, 2, 3, 4
    ) d
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_customer_segments_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET statement_timeout TO '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      COALESCE(NULLIF(TRIM("Klant"), ''), 'Onbekend') AS klant,
      "Locatie" AS locatie,
      "Product" AS product,
      COALESCE(
        "Druk",
        CASE
          WHEN UPPER(COALESCE("Product", '')) LIKE '%VLOEIB%'
            OR UPPER(COALESCE("Product", '')) LIKE '%LIQUID%'
            OR UPPER(COALESCE("Product", '')) LIKE '%DROOGIJS%'
          THEN NULL
          WHEN UPPER(COALESCE("Product", '')) LIKE '%300B%'
            OR UPPER(COALESCE("Product", '')) LIKE '%300 BAR%'
            OR UPPER(COALESCE("Product", '')) LIKE '%300 B%'
          THEN 300
          ELSE 200
        END
      )::integer AS druk,
      COALESCE(SUM("Aantal"), 0) AS totaal_aantal,
      COUNT(*)::integer AS order_count,
      MIN(("Datum" AT TIME ZONE 'Europe/Amsterdam')::date)::text AS first_order_date,
      MAX(("Datum" AT TIME ZONE 'Europe/Amsterdam')::date)::text AS last_order_date
    FROM public."Productie"
    WHERE "Datum" >= (p_from::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND "Datum" < ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
    GROUP BY 1, 2, 3, 4
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_productie_yearly_monthly_totals(p_start_year integer DEFAULT 2017)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET statement_timeout TO '25s'
AS $function$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      EXTRACT(YEAR FROM m.maand_start)::integer AS jaar,
      EXTRACT(MONTH FROM m.maand_start)::integer AS maand,
      m.locatie,
      m.product,
      m.druk,
      m.totaal_aantal
    FROM (
      SELECT
        date_trunc('month', "Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS maand_start,
        "Locatie" AS locatie,
        "Product" AS product,
        COALESCE(
          "Druk",
          CASE
            WHEN UPPER(COALESCE("Product", '')) LIKE '%VLOEIB%'
              OR UPPER(COALESCE("Product", '')) LIKE '%LIQUID%'
              OR UPPER(COALESCE("Product", '')) LIKE '%DROOGIJS%'
            THEN NULL
            WHEN UPPER(COALESCE("Product", '')) LIKE '%300B%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 BAR%'
              OR UPPER(COALESCE("Product", '')) LIKE '%300 B%'
            THEN 300
            ELSE 200
          END
        )::integer AS druk,
        COALESCE(SUM("Aantal"), 0) AS totaal_aantal
      FROM public."Productie"
      WHERE "Datum" >= make_timestamptz(p_start_year, 1, 1, 0, 0, 0, 'Europe/Amsterdam')
      GROUP BY 1, 2, 3, 4
    ) m
    ORDER BY 1 DESC, 2 ASC
  ) t;
$function$;

NOTIFY pgrst, 'reload schema';
