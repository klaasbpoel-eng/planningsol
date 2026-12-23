-- Optimize database fetching: covering indexes, Afname polling/paging indexes, duplicate index cleanup, and faster aggregation RPCs

-- 1. Remove exact-duplicate UNIQUE ("SyncID") constraints (keeping *_SyncID_unique_key used by ensure_sync_table)
ALTER TABLE public."Productie" DROP CONSTRAINT IF EXISTS "Productie_SyncID_key";
ALTER TABLE public."Afname" DROP CONSTRAINT IF EXISTS "Afname_SyncID_key";
ALTER TABLE public."Voorraad" DROP CONSTRAINT IF EXISTS "Voorraad_SyncID_key";

-- 2. Replace partial/unused Productie date indexes with a true covering index for all report RPCs
--    plus deterministic (Datum DESC, id ASC) indexes for Vulwachtrij paging
DROP INDEX IF EXISTS public.idx_productie_datum_covering;
DROP INDEX IF EXISTS public.idx_productie_datum_druk_covering;
DROP INDEX IF EXISTS public.idx_productie_jaar_locatie_datum;
DROP INDEX IF EXISTS public.idx_productie_datum;

CREATE INDEX IF NOT EXISTS idx_productie_report_all_covering
  ON public."Productie" ("Datum")
  INCLUDE ("Locatie", "Product", "Capaciteit", "Klant", "Druk", "Aantal");

CREATE INDEX IF NOT EXISTS idx_productie_datum_desc_id
  ON public."Productie" ("Datum" DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_productie_jaar_datum_id
  ON public."Productie" ("Jaar", "Datum" DESC, id ASC);

-- 3. Optimize Afname polling (LIMIT 1 latest created_at) and date-windowed paging
CREATE INDEX IF NOT EXISTS idx_afname_created_at_datum_nn
  ON public."Afname" (created_at DESC NULLS LAST)
  WHERE "Datum" IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_afname_datum_desc_id
  ON public."Afname" ("Datum" DESC, id ASC);

DROP INDEX IF EXISTS public.idx_afname_datum;

-- 4. Optimize all 4 Productie aggregation RPCs (group on native date/int keys before formatting,
--    avoid double JSON text/jsonb parsing, and add function-level statement_timeout headroom)
CREATE OR REPLACE FUNCTION public.get_productie_daily_agg(
  p_from date,
  p_to date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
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
SET statement_timeout = '25s'
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.get_productie_yearly_monthly_totals(
  p_start_year integer DEFAULT 2017
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT
      EXTRACT(YEAR FROM m.maand_start)::integer AS jaar,
      EXTRACT(MONTH FROM m.maand_start)::integer AS maand,
      m.locatie,
      m.druk,
      m.totaal_aantal
    FROM (
      SELECT
        date_trunc('month', "Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS maand_start,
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
      GROUP BY 1, 2, 3
    ) m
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
SET statement_timeout = '25s'
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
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

GRANT EXECUTE ON FUNCTION public.get_productie_daily_agg(date, date) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_period_agg(date, date) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_yearly_monthly_totals(integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_customer_segments_agg(date, date) TO authenticated, anon;

ANALYZE public."Productie";
ANALYZE public."Afname";
ANALYZE public."Voorraad";

-- 5. Single-roundtrip RPC for FillPlanning / Vandaag Afname lookback window (replaces 71-page OFFSET storm)
CREATE OR REPLACE FUNCTION public.get_afname_for_fill_plan(
  p_since date
)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
  SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)
  FROM (
    SELECT
      "SyncID",
      "Datum",
      "Locatie",
      "Product",
      "TypeVerpakking",
      "Capaciteit",
      "Aantal",
      "Klant",
      "Stad",
      "Gebruiker",
      created_at
    FROM public."Afname"
    WHERE "Datum" >= (p_since::timestamp AT TIME ZONE 'Europe/Amsterdam')
    ORDER BY "Datum" DESC, id ASC
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_afname_for_fill_plan(date) TO authenticated, anon;
