-- Include Druk (200 / 300 bar) in Productie report aggregation RPCs
CREATE INDEX IF NOT EXISTS idx_productie_datum_druk_covering
  ON public."Productie" ("Datum", "Locatie", "Product", "Druk")
  INCLUDE ("Aantal");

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
      COALESCE(
        "Druk",
        CASE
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
  ) t;
$$;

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
      COALESCE(
        "Druk",
        CASE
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
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_productie_daily_agg(date, date) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_period_agg(date, date) TO authenticated, anon;
