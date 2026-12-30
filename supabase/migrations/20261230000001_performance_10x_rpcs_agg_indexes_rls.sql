-- ============================================================================
-- Migration: 10x Performance Optimization — Private Aggregates, RPCs, Indexes & RLS
-- Applied live on project sbngjpnvxwwlchenyhhy on 2026-12-30.
-- Safe and idempotent to replay on fresh or existing databases.
-- ============================================================================

-- 1. Non-exposed schema for pre-aggregated production summaries & fill-plan cache
CREATE SCHEMA IF NOT EXISTS private_agg;
REVOKE ALL ON SCHEMA private_agg FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private_agg.productie_daily_summary (
  dag date NOT NULL,
  locatie_key text NOT NULL,
  product_key text NOT NULL,
  druk_key integer NOT NULL,
  locatie text,
  product text,
  druk integer,
  totaal_aantal numeric NOT NULL DEFAULT 0,
  order_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (dag, locatie_key, product_key, druk_key)
);

CREATE TABLE IF NOT EXISTS private_agg.productie_monthly_summary (
  maand_start date NOT NULL,
  locatie_key text NOT NULL,
  product_key text NOT NULL,
  druk_key integer NOT NULL,
  locatie text,
  product text,
  druk integer,
  totaal_aantal numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (maand_start, locatie_key, product_key, druk_key)
);

CREATE TABLE IF NOT EXISTS private_agg.productie_period_agg (
  maand_start date NOT NULL,
  locatie_key text NOT NULL,
  product_key text NOT NULL,
  capaciteit_key text NOT NULL,
  klant_key text NOT NULL,
  druk_key integer NOT NULL,
  locatie text,
  product text,
  capaciteit numeric,
  klant text,
  druk integer,
  totaal_aantal numeric NOT NULL DEFAULT 0,
  order_count integer NOT NULL DEFAULT 0,
  first_order_date date,
  last_order_date date,
  PRIMARY KEY (maand_start, locatie_key, product_key, capaciteit_key, klant_key, druk_key)
);

CREATE TABLE IF NOT EXISTS private_agg.fill_plan_agg_cache (
  cache_key text PRIMARY KEY,
  afname_version text NOT NULL,
  payload jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Statement-level incremental aggregate refresh triggers on public."Productie"
CREATE OR REPLACE FUNCTION private_agg.refresh_productie_for_dates(p_days date[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
AS $$
DECLARE
  v_min_day date;
  v_max_day date;
  v_months date[];
  v_m date;
BEGIN
  IF p_days IS NULL OR array_length(p_days, 1) IS NULL THEN
    RETURN;
  END IF;

  SELECT MIN(d), MAX(d) INTO v_min_day, v_max_day FROM unnest(p_days) AS d WHERE d IS NOT NULL;
  IF v_min_day IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM private_agg.productie_daily_summary WHERE dag = ANY(p_days);

  INSERT INTO private_agg.productie_daily_summary (
    dag, locatie_key, product_key, druk_key, locatie, product, druk, totaal_aantal, order_count
  )
  WITH base AS (
    SELECT
      ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS dag,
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
      "Aantal" AS aantal
    FROM public."Productie"
    WHERE "Datum" >= (v_min_day::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND "Datum" < ((v_max_day + 1)::timestamp AT TIME ZONE 'Europe/Amsterdam')
      AND ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date = ANY(p_days)
  )
  SELECT
    dag, COALESCE(locatie, ''), COALESCE(product, ''), COALESCE(druk, -1),
    locatie, product, druk, COALESCE(SUM(aantal), 0), COUNT(*)::integer
  FROM base
  GROUP BY 1, 2, 3, 4, 5, 6, 7;

  SELECT array_agg(DISTINCT date_trunc('month', d)::date) INTO v_months
  FROM unnest(p_days) AS d WHERE d IS NOT NULL;

  DELETE FROM private_agg.productie_monthly_summary WHERE maand_start = ANY(v_months);

  INSERT INTO private_agg.productie_monthly_summary (
    maand_start, locatie_key, product_key, druk_key, locatie, product, druk, totaal_aantal
  )
  SELECT
    date_trunc('month', dag)::date,
    locatie_key, product_key, druk_key,
    locatie, product, druk, COALESCE(SUM(totaal_aantal), 0)
  FROM private_agg.productie_daily_summary
  WHERE date_trunc('month', dag)::date = ANY(v_months)
  GROUP BY 1, 2, 3, 4, 5, 6, 7;

  DELETE FROM private_agg.productie_period_agg WHERE maand_start = ANY(v_months);

  FOREACH v_m IN ARRAY v_months LOOP
    INSERT INTO private_agg.productie_period_agg (
      maand_start, locatie_key, product_key, capaciteit_key, klant_key, druk_key,
      locatie, product, capaciteit, klant, druk,
      totaal_aantal, order_count, first_order_date, last_order_date
    )
    WITH base AS (
      SELECT
        ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS dag,
        "Locatie" AS locatie,
        "Product" AS product,
        "Capaciteit" AS capaciteit,
        "Klant" AS klant,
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
        "Aantal" AS aantal
      FROM public."Productie"
      WHERE "Datum" >= (v_m::timestamp AT TIME ZONE 'Europe/Amsterdam')
        AND "Datum" < (((v_m + INTERVAL '1 month')::date)::timestamp AT TIME ZONE 'Europe/Amsterdam')
    )
    SELECT
      v_m, COALESCE(locatie, ''), COALESCE(product, ''), COALESCE(capaciteit::text, ''), COALESCE(klant, ''), COALESCE(druk, -1),
      locatie, product, capaciteit, klant, druk,
      COALESCE(SUM(aantal), 0), COUNT(*)::integer, MIN(dag), MAX(dag)
    FROM base
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION private_agg.trg_productie_agg_ins()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
AS $$
DECLARE v_days date[];
BEGIN
  SELECT array_agg(DISTINCT ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date) INTO v_days FROM new_rows WHERE "Datum" IS NOT NULL;
  PERFORM private_agg.refresh_productie_for_dates(v_days);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private_agg.trg_productie_agg_upd()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
AS $$
DECLARE v_days date[];
BEGIN
  SELECT array_agg(DISTINCT d) INTO v_days FROM (
    SELECT ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS d FROM old_rows WHERE "Datum" IS NOT NULL
    UNION
    SELECT ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS d FROM new_rows WHERE "Datum" IS NOT NULL
  ) u;
  PERFORM private_agg.refresh_productie_for_dates(v_days);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private_agg.trg_productie_agg_del()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
AS $$
DECLARE v_days date[];
BEGIN
  SELECT array_agg(DISTINCT ("Datum" AT TIME ZONE 'Europe/Amsterdam')::date) INTO v_days FROM old_rows WHERE "Datum" IS NOT NULL;
  PERFORM private_agg.refresh_productie_for_dates(v_days);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_productie_agg_ins ON public."Productie";
CREATE TRIGGER trg_productie_agg_ins
  AFTER INSERT ON public."Productie"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private_agg.trg_productie_agg_ins();

DROP TRIGGER IF EXISTS trg_productie_agg_upd ON public."Productie";
CREATE TRIGGER trg_productie_agg_upd
  AFTER UPDATE ON public."Productie"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private_agg.trg_productie_agg_upd();

DROP TRIGGER IF EXISTS trg_productie_agg_del ON public."Productie";
CREATE TRIGGER trg_productie_agg_del
  AFTER DELETE ON public."Productie"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private_agg.trg_productie_agg_del();

-- 3. Fast Production Reporting RPCs backed by private_agg
CREATE OR REPLACE FUNCTION public.get_productie_yearly_monthly_totals(p_start_year integer DEFAULT 2017)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
SET statement_timeout TO '25s'
AS $$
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
    WHERE maand_start >= make_date(p_start_year, 1, 1)
    ORDER BY 1 DESC, 2 ASC
  ) t;
$$;

CREATE OR REPLACE FUNCTION public.get_productie_period_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
SET statement_timeout TO '25s'
AS $$
DECLARE
  v_full_start date;
  v_full_end date;
  v_res jsonb;
BEGIN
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
$$;

CREATE OR REPLACE FUNCTION public.get_productie_daily_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
SET statement_timeout TO '25s'
AS $$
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
    WHERE dag >= p_from AND dag <= p_to
  ) t;
$$;

CREATE OR REPLACE FUNCTION public.get_productie_customer_segments_agg(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
SET statement_timeout TO '25s'
AS $$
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
    WHERE b.full_start <= b.full_end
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
    WHERE (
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
$$;

-- 4. Server-side Voorraad signature & Cached Fill-Plan Aggregation RPC (~9 ms warm)
CREATE OR REPLACE FUNCTION public.get_voorraad_signature()
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    COUNT(*)::text || '-' ||
    md5(COALESCE(string_agg(id::text || ':' || COALESCE("Aantal", 0)::numeric::text, ',' ORDER BY id::text), ''))
  FROM public."Voorraad";
$$;

CREATE OR REPLACE FUNCTION private_agg.compute_fill_plan_agg_uncached(p_since date, p_today date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET work_mem TO '32MB'
SET statement_timeout TO '25s'
AS $$
  WITH params AS (
    SELECT p_today AS today_dt, p_since AS since_dt
  ),
  active_pkgs AS (
    SELECT
      bundle_capacity_liters::numeric AS bundle_cap,
      GREATEST(1, COALESCE(cylinders_per_pack, 1))::integer AS mult,
      GREATEST(1, COALESCE(single_cylinder_liters, 50))::numeric AS unit_cap
    FROM public.gas_packages
    WHERE is_active IS NOT FALSE AND bundle_capacity_liters > 0
  ),
  raw_afname AS (
    SELECT
      a."SyncID" AS sync_id,
      (a."Datum" AT TIME ZONE 'Europe/Amsterdam')::date AS dag,
      COALESCE(a."Locatie", '') AS raw_loc,
      COALESCE(a."Product", '') AS raw_prod,
      COALESCE(a."TypeVerpakking", '') AS raw_pkg,
      COALESCE(a."Capaciteit", 0)::numeric AS raw_cap_zero,
      GREATEST(1, COALESCE(a."Capaciteit", 1))::numeric AS raw_cap,
      COALESCE(a."Aantal", 0)::numeric AS raw_aantal,
      COALESCE(a."Klant", '') AS raw_klant,
      COALESCE(a."Gebruiker", '') AS raw_gebruiker,
      a.created_at
    FROM public."Afname" a
    CROSS JOIN params p
    WHERE a."Datum" >= (p.since_dt::timestamp AT TIME ZONE 'Europe/Amsterdam')
  ),
  intake_per_loc AS (
    SELECT
      CASE
        WHEN lower(COALESCE(sync_id, '') || ' ' || raw_loc) LIKE '%tilburg%' THEN 'Tilburg'
        WHEN lower(COALESCE(sync_id, '') || ' ' || raw_loc) LIKE '%emmen%' THEN 'Emmen'
        ELSE 'Overig'
      END AS location,
      MAX(dag)::text AS "lastDeliveryDate",
      MAX(created_at) AS "lastReceivedAt"
    FROM raw_afname
    WHERE dag IS NOT NULL
    GROUP BY 1
  ),
  intake_json AS (
    SELECT jsonb_build_object(
      'locations', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'location', location, 'lastDeliveryDate', "lastDeliveryDate", 'lastReceivedAt', "lastReceivedAt"
      )) FROM intake_per_loc), '[]'::jsonb),
      'lastReceivedAt', (SELECT MAX("lastReceivedAt") FROM intake_per_loc)
    ) AS val
  ),
  keyed AS (
    SELECT
      r.*,
      lower(trim(r.raw_klant)) AS cust_key,
      CASE
        WHEN r.dag IS NOT NULL AND trim(r.raw_klant) <> '' AND trim(r.raw_prod) <> ''
        THEN r.dag::text || '|' || lower(trim(r.raw_loc)) || '|' || lower(trim(r.raw_prod)) || '|' ||
             lower(trim(r.raw_pkg)) || '|' || r.raw_cap_zero::text || '|' || lower(trim(r.raw_klant)) || '|' || lower(trim(r.raw_gebruiker))
        ELSE NULL
      END AS event_key
    FROM raw_afname r
  ),
  event_stats AS (
    SELECT event_key, cust_key, COUNT(*) AS cnt, (MIN(raw_aantal) <> MAX(raw_aantal)) AS has_diff_qty
    FROM keyed WHERE event_key IS NOT NULL
    GROUP BY event_key, cust_key HAVING COUNT(*) > 1
  ),
  separate_branch_customers AS (
    SELECT cust_key FROM event_stats
    GROUP BY cust_key HAVING COUNT(*) FILTER (WHERE has_diff_qty) > COUNT(*) FILTER (WHERE NOT has_diff_qty)
  ),
  dedup_ranked AS (
    SELECT
      k.*,
      CASE
        WHEN k.event_key IS NULL OR sbc.cust_key IS NOT NULL THEN 1
        ELSE ROW_NUMBER() OVER (PARTITION BY k.event_key, k.raw_aantal ORDER BY k.created_at DESC NULLS LAST, k.sync_id ASC NULLS LAST)
      END AS dedup_rn
    FROM keyed k
    LEFT JOIN separate_branch_customers sbc ON sbc.cust_key = k.cust_key
  ),
  cleaned AS (
    SELECT
      d.dag,
      trim(d.raw_prod) AS product,
      trim(d.raw_pkg) AS package_type,
      trim(d.raw_klant) AS customer_name,
      CASE
        WHEN lower(COALESCE(d.sync_id, '') || ' ' || d.raw_loc) LIKE '%tilburg%' THEN 'Tilburg'
        WHEN lower(COALESCE(d.sync_id, '') || ' ' || d.raw_loc) LIKE '%emmen%' THEN 'Emmen'
        ELSE 'Overig'
      END AS norm_loc,
      d.raw_cap,
      COALESCE(gp.unit_cap, d.raw_cap) AS eff_cap,
      d.raw_aantal * COALESCE(gp.mult, 1) AS eff_aantal,
      COALESCE(gp.mult, 1) AS pack_size,
      (
        COALESCE(gp.mult, 1) > 1
        OR lower(trim(d.raw_pkg)) ~ '(bundel|bundle|pakket|quad)'
        OR lower(trim(d.raw_prod)) ~ '(bundle|bundel)'
        OR ((lower(trim(d.raw_pkg)) ~ 'off-?shore' OR lower(trim(d.raw_prod)) ~ 'off-?shore') AND d.raw_cap >= 200)
      ) AS is_bundle,
      d.sync_id
    FROM dedup_ranked d
    LEFT JOIN active_pkgs gp ON gp.bundle_cap = d.raw_cap
    WHERE d.dedup_rn = 1 AND d.dag IS NOT NULL AND trim(d.raw_prod) <> '' AND trim(d.raw_klant) <> '' AND lower(trim(d.raw_prod)) NOT LIKE '%leeg%'
  ),
  filtered AS (
    SELECT
      c.*,
      CASE WHEN c.is_bundle THEN (CASE WHEN c.raw_cap >= 200 THEN c.raw_cap ELSE 800 END) ELSE c.raw_cap END AS display_cap
    FROM cleaned c
    WHERE NOT (
      NOT ((c.is_bundle OR (c.product || ' ' || c.package_type) ~* '\bbund(?:le|el)s?\b|\bpakket')
           AND (c.product || ' ' || c.package_type) ~* '\bzuurstof\s+3[.,]5\b')
      AND (c.product || ' ' || c.package_type) ~* '300\s*bar'
      AND c.customer_name ~* '\b(?:D00|D14)\b|NTG\s*(?:Tilburg|Emmen)|SOL\s+Nederland[-\s]*(?:Depot\s+)?(?:Tilburg|Emmen)'
    )
  ),
  buckets_agg AS (
    SELECT
      product, package_type, norm_loc AS location, eff_cap,
      (EXTRACT(ISODOW FROM dag)::integer - 1) AS dow_idx,
      LEAST(11, GREATEST(0, ((p.today_dt - dag) / 7)))::integer AS week_age,
      SUM(eff_aantal) AS qty
    FROM filtered CROSS JOIN params p
    WHERE dag >= (p.today_dt - 84) AND dag <= p.today_dt AND eff_aantal > 0 AND EXTRACT(ISODOW FROM dag) BETWEEN 1 AND 5
    GROUP BY 1, 2, 3, 4, 5, 6
  ),
  buckets_by_prod AS (
    SELECT product, package_type, location, eff_cap, jsonb_agg(jsonb_build_array(dow_idx, week_age, qty)) AS sparse_buckets
    FROM buckets_agg GROUP BY 1, 2, 3, 4
  ),
  scheduled_agg AS (
    SELECT product, package_type, norm_loc AS location, eff_cap, dag::text AS dt, SUM(eff_aantal) AS qty
    FROM filtered CROSS JOIN params p
    WHERE dag > p.today_dt AND eff_aantal > 0
    GROUP BY 1, 2, 3, 4, 5
  ),
  scheduled_by_prod AS (
    SELECT product, package_type, location, eff_cap, jsonb_object_agg(dt, qty) AS scheduled_map
    FROM scheduled_agg GROUP BY 1, 2, 3, 4
  ),
  product_base AS (
    SELECT
      f.product, f.package_type, f.norm_loc AS location, f.eff_cap,
      BOOL_OR(f.is_bundle) AS is_bundle, MAX(f.pack_size) AS pack_size, MAX(f.display_cap) AS display_cap,
      COALESCE(SUM(f.eff_aantal) FILTER (WHERE f.eff_aantal > 0 AND f.dag >= (p.today_dt - 365) AND f.dag <= (p.today_dt - 337)), 0) AS ly_target_4w,
      COALESCE(SUM(f.eff_aantal) FILTER (WHERE f.eff_aantal > 0 AND f.dag >= (p.today_dt - 449) AND f.dag <= (p.today_dt - 366)), 0) AS ly_base_12w
    FROM filtered f CROSS JOIN params p
    GROUP BY 1, 2, 3, 4
  ),
  product_stats_json AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'product', pb.product, 'packageType', pb.package_type, 'location', pb.location,
      'capacityPerUnit', pb.eff_cap, 'isBundle', pb.is_bundle, 'packSize', pb.pack_size,
      'displayCapacityLiters', pb.display_cap, 'lyTarget4w', pb.ly_target_4w, 'lyBase12w', pb.ly_base_12w,
      'buckets', COALESCE(bp.sparse_buckets, '[]'::jsonb), 'scheduled', sp.scheduled_map
    )), '[]'::jsonb) AS val
    FROM product_base pb
    LEFT JOIN buckets_by_prod bp ON bp.product = pb.product AND bp.package_type = pb.package_type AND bp.location = pb.location AND bp.eff_cap = pb.eff_cap
    LEFT JOIN scheduled_by_prod sp ON sp.product = pb.product AND sp.package_type = pb.package_type AND sp.location = pb.location AND sp.eff_cap = pb.eff_cap
  ),
  cust_ordered AS (
    SELECT
      f.customer_name, f.product, f.package_type, f.norm_loc AS location, f.eff_cap, f.dag, f.eff_aantal,
      LAG(f.dag) OVER (PARTITION BY f.customer_name, f.product, f.package_type, f.eff_cap, f.norm_loc ORDER BY f.dag ASC, f.sync_id ASC) AS prev_dag,
      ROW_NUMBER() OVER (PARTITION BY f.customer_name, f.product, f.package_type, f.eff_cap, f.norm_loc ORDER BY f.dag DESC, f.sync_id DESC) AS rev_rn
    FROM filtered f CROSS JOIN params p
    WHERE f.dag >= (p.today_dt - 365) AND f.dag <= p.today_dt
  ),
  cust_agg AS (
    SELECT
      customer_name, product, package_type, location, eff_cap,
      COUNT(*)::integer AS delivery_count, MAX(dag) AS last_delivery_date,
      AVG(eff_aantal) FILTER (WHERE rev_rn <= 6) AS avg_amount,
      GREATEST(1, ROUND(COALESCE(
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY (dag - prev_dag)) FILTER (WHERE prev_dag IS NOT NULL AND (dag - prev_dag) > 0),
        GREATEST(1, ROUND(COALESCE(SUM(CASE WHEN prev_dag IS NOT NULL AND (dag - prev_dag) > 0 THEN (dag - prev_dag) ELSE 0 END), 0)::numeric / NULLIF(COUNT(*) - 1, 0)))
      )))::integer AS median_interval
    FROM cust_ordered GROUP BY 1, 2, 3, 4, 5 HAVING COUNT(*) >= 2
  ),
  cust_schedules_json AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'customerName', ca.customer_name, 'product', ca.product, 'packageType', ca.package_type,
      'location', ca.location, 'capacityPerUnit', ca.eff_cap, 'lastDeliveryDate', ca.last_delivery_date::text,
      'medianInterval', ca.median_interval, 'avgAmount', ROUND(COALESCE(ca.avg_amount, 0)::numeric, 4),
      'deliveryCount', ca.delivery_count
    )), '[]'::jsonb) AS val
    FROM cust_agg ca CROSS JOIN params p
    WHERE (p.today_dt - ca.last_delivery_date) <= (ca.median_interval * 2)
  )
  SELECT jsonb_build_object(
    'productStats', (SELECT val FROM product_stats_json),
    'customerSchedules', (SELECT val FROM cust_schedules_json),
    'intake', (SELECT val FROM intake_json),
    'rawAfnameCount', (SELECT COUNT(*) FROM raw_afname)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_fill_plan_agg(p_since date, p_today date DEFAULT NULL::date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private_agg'
SET work_mem TO '32MB'
SET statement_timeout TO '25s'
AS $$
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
$$;

-- 5. Single-RPC SQL Sync Health Check (~38 ms instead of 16 REST requests)
CREATE OR REPLACE FUNCTION public.get_sync_tables_health(p_tables text[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tbl text;
  v_oid regclass;
  v_est bigint;
  v_has_datum boolean;
  v_has_created boolean;
  v_latest text;
  v_result jsonb := '[]'::jsonb;
BEGIN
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
$$;

-- 6. Fast Distinct Column Values RPC for RamsesCorrecties filter dropdown
CREATE OR REPLACE FUNCTION public.get_ramses_correcties_distinct_values(p_column text, p_code_column text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_col_valid boolean;
  v_code_valid boolean := false;
  v_res jsonb;
BEGIN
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
      'SELECT COALESCE(jsonb_agg(jsonb_build_object(%L, val, %L, code_val)), ''[]''::jsonb)
       FROM (
         SELECT DISTINCT %I::text AS val, %I::text AS code_val
         FROM public."RamsesCorrecties"
         WHERE %I IS NOT NULL
         ORDER BY 1 ASC NULLS LAST
         LIMIT 2000
       ) t',
      p_column, p_code_column, p_column, p_code_column, p_column
    ) INTO v_res;
  ELSE
    EXECUTE format(
      'SELECT COALESCE(jsonb_agg(jsonb_build_object(%L, val)), ''[]''::jsonb)
       FROM (
         SELECT DISTINCT %I::text AS val
         FROM public."RamsesCorrecties"
         WHERE %I IS NOT NULL
         ORDER BY 1 ASC NULLS LAST
         LIMIT 2000
       ) t',
      p_column, p_column, p_column
    ) INTO v_res;
  END IF;

  RETURN COALESCE(v_res, '[]'::jsonb);
END;
$$;

-- 7. Strict execution grants on all new/updated RPCs
REVOKE ALL ON FUNCTION public.get_productie_yearly_monthly_totals(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_yearly_monthly_totals(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_productie_period_agg(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_period_agg(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_productie_daily_agg(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_daily_agg(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_productie_customer_segments_agg(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_productie_customer_segments_agg(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_voorraad_signature() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_voorraad_signature() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_fill_plan_agg(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fill_plan_agg(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_sync_tables_health(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sync_tables_health(text[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_ramses_correcties_distinct_values(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ramses_correcties_distinct_values(text, text) TO authenticated, service_role;

-- 8. Hot-path indexes & duplicate constraint cleanup
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ambulance_trips_scheduled_date ON public.ambulance_trips (scheduled_date);
CREATE INDEX IF NOT EXISTS idx_time_off_requests_date_range ON public.time_off_requests (start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_planning_ramses_datum_desc ON public."PlanningRamses" ("Datum" DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_ramses_correcties_datum_desc ON public."RamsesCorrecties" ("Datum" DESC NULLS LAST);

ALTER TABLE IF EXISTS public.sql_sync_saved_queries
  DROP CONSTRAINT IF EXISTS sql_sync_saved_queries_query_id_unique_key;
