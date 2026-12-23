-- =============================================================================
-- JAARTELLING ONBEKENDE EMBALLAGE (ALLEEN EMMEN)
-- Aparte registratietabel los van geïmporteerde ERP/Ramses-tabellen
-- (Voorraad, PlanningRamses, RamsesCorrecties blijven onaangeraakt).
-- Alleen admins en supervisors mogen lezen en schrijven.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_count_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_year integer NOT NULL CHECK (count_year BETWEEN 2020 AND 2100),
  count_date date NOT NULL DEFAULT CURRENT_DATE,
  location public.production_location NOT NULL DEFAULT 'sol_emmen' CHECK (location = 'sol_emmen'),
  category text NOT NULL CHECK (category IN ('cilinder', 'bundel', 'eps_doos', 'droogijscontainer', 'overig')),
  reason text NOT NULL DEFAULT 'niet_in_erp' CHECK (reason IN ('niet_in_erp', 'onleesbare_barcode', 'geen_label', 'vreemd_eigendom', 'overig')),
  status text NOT NULL DEFAULT 'nieuw' CHECK (status IN ('nieuw', 'in_onderzoek', 'verwerkt_in_erp', 'vreemd_retour', 'afvoeren')),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 100000),
  scan_code text,
  temp_label text,
  zone text,
  serial_number text,
  owner_type text CHECK (owner_type IS NULL OR owner_type IN ('sol', 'vreemd', 'onbekend')),
  gas_description text,
  capacity_label text,
  inspection_date text,
  packaging_type text,
  has_wheels boolean,
  condition text CHECK (condition IS NULL OR condition IN ('goed', 'beschadigd', 'afkeur', 'onbekend')),
  customer_imprint text,
  notes text,
  erp_reference text,
  counted_by uuid,
  counted_by_email text,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_count_items TO authenticated;
GRANT ALL ON public.inventory_count_items TO service_role;

ALTER TABLE public.inventory_count_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and supervisors read inventory_count_items" ON public.inventory_count_items;
CREATE POLICY "Admins and supervisors read inventory_count_items"
ON public.inventory_count_items FOR SELECT
TO authenticated
USING (
  public.is_admin()
  OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
);

DROP POLICY IF EXISTS "Admins and supervisors insert inventory_count_items" ON public.inventory_count_items;
CREATE POLICY "Admins and supervisors insert inventory_count_items"
ON public.inventory_count_items FOR INSERT
TO authenticated
WITH CHECK (
  location = 'sol_emmen'
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Admins and supervisors update inventory_count_items" ON public.inventory_count_items;
CREATE POLICY "Admins and supervisors update inventory_count_items"
ON public.inventory_count_items FOR UPDATE
TO authenticated
USING (
  public.is_admin()
  OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
)
WITH CHECK (
  location = 'sol_emmen'
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Admins and supervisors delete inventory_count_items" ON public.inventory_count_items;
CREATE POLICY "Admins and supervisors delete inventory_count_items"
ON public.inventory_count_items FOR DELETE
TO authenticated
USING (
  public.is_admin()
  OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
);

CREATE INDEX IF NOT EXISTS idx_inventory_count_year_status
  ON public.inventory_count_items (count_year, status);

CREATE INDEX IF NOT EXISTS idx_inventory_count_year_category
  ON public.inventory_count_items (count_year, category);

-- Voorkom dubbele scans of dubbele tijdelijke labels binnen hetzelfde teljaar
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_count_year_scan_code
  ON public.inventory_count_items (count_year, upper(scan_code))
  WHERE scan_code IS NOT NULL AND btrim(scan_code) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_count_year_temp_label
  ON public.inventory_count_items (count_year, upper(temp_label))
  WHERE temp_label IS NOT NULL AND btrim(temp_label) <> '';

DROP TRIGGER IF EXISTS trg_inventory_count_items_updated_at ON public.inventory_count_items;
CREATE TRIGGER trg_inventory_count_items_updated_at
BEFORE UPDATE ON public.inventory_count_items
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
