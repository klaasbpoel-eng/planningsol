-- Include druk (200 / 300 bar) in yearly monthly totals and customer segmentation RPCs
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
      COALESCE(
        "Druk",
        CASE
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
    ORDER BY 1 DESC, 2 ASC
  ) t;
$$;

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
      COALESCE(
        "Druk",
        CASE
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
$$;

GRANT EXECUTE ON FUNCTION public.get_productie_yearly_monthly_totals(integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_customer_segments_agg(date, date) TO authenticated, anon;
