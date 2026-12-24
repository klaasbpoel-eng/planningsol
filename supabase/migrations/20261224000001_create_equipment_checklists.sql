-- =============================================================================
-- RE.SOL.053.97.9 - Checklist voor controle cilinders, bundels en afsluiters
-- Revisiedatum: 19 december 2022 (1/1)
-- Afgeronde (vrijgegeven/afgekeurde) controles zijn onwijzigbaar (ALCOA+).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.equipment_checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_code text NOT NULL DEFAULT 'RE.SOL.053.97.9',
  doc_revision_date text NOT NULL DEFAULT '19 december 2022',
  location public.production_location NOT NULL DEFAULT 'sol_emmen',
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'afgerond')),

  -- Algemene kopgegevens
  order_number text,
  supplier text,
  received_date date,
  owner text,
  quantity integer CHECK (quantity IS NULL OR (quantity >= 0 AND quantity <= 100000)),
  volume_liters text,
  product_categories text[] NOT NULL DEFAULT '{}',
  cylinder_conditions text[] NOT NULL DEFAULT '{}',
  valve_conditions text[] NOT NULL DEFAULT '{}',
  valve_types text[] NOT NULL DEFAULT '{}',

  -- Sectie: Cilinders
  cylinder_serial_number text,
  cylinder_checks jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(cylinder_checks) = 'object'),
  cylinder_remarks text,

  -- Sectie: Bundel
  bundle_serial_number text,
  bundle_checks jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(bundle_checks) = 'object'),
  bundle_remarks text,

  -- Sectie: Afsluiters
  valve_serial_number text,
  valve_cap_types text[] NOT NULL DEFAULT '{}',
  valve_operation_types text[] NOT NULL DEFAULT '{}',
  valve_checks jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(valve_checks) = 'object'),
  valve_remarks text,

  -- Ondertekening controleur
  inspector_name text,
  inspector_date date,
  inspector_signature text,

  -- Ondertekening QC
  qc_decision text CHECK (qc_decision IS NULL OR qc_decision IN ('vrijgegeven', 'afgekeurd')),
  qc_name text,
  qc_date date,
  qc_signature text,

  -- Auditvelden
  created_by uuid NOT NULL DEFAULT auth.uid(),
  qc_signed_by uuid,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_equipment_checklists_finalized
    CHECK (status <> 'afgerond' OR (qc_decision IS NOT NULL AND finalized_at IS NOT NULL))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_checklists TO authenticated;
GRANT ALL ON public.equipment_checklists TO service_role;

ALTER TABLE public.equipment_checklists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read equipment checklists" ON public.equipment_checklists;
CREATE POLICY "Read equipment checklists"
ON public.equipment_checklists FOR SELECT
TO authenticated
USING (
  status = 'afgerond'
  OR created_by = (select auth.uid())
  OR public.has_elevated_role((select auth.uid()))
);

DROP POLICY IF EXISTS "Elevated roles insert equipment checklists" ON public.equipment_checklists;
CREATE POLICY "Elevated roles insert equipment checklists"
ON public.equipment_checklists FOR INSERT
TO authenticated
WITH CHECK (
  created_by = (select auth.uid())
  AND public.has_elevated_role((select auth.uid()))
);

DROP POLICY IF EXISTS "Update draft equipment checklists" ON public.equipment_checklists;
CREATE POLICY "Update draft equipment checklists"
ON public.equipment_checklists FOR UPDATE
TO authenticated
USING (
  status = 'concept'
  AND public.has_elevated_role((select auth.uid()))
)
WITH CHECK (
  (
    status = 'concept'
    AND public.has_elevated_role((select auth.uid()))
  )
  OR (
    status = 'afgerond'
    AND qc_decision IS NOT NULL
    AND (
      public.is_admin()
      OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
    )
  )
);

DROP POLICY IF EXISTS "Delete draft equipment checklists" ON public.equipment_checklists;
CREATE POLICY "Delete draft equipment checklists"
ON public.equipment_checklists FOR DELETE
TO authenticated
USING (
  status = 'concept'
  AND (
    created_by = (select auth.uid())
    OR public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

CREATE INDEX IF NOT EXISTS idx_equipment_checklists_loc_date
  ON public.equipment_checklists (location, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_equipment_checklists_status
  ON public.equipment_checklists (status, qc_decision);

CREATE INDEX IF NOT EXISTS idx_equipment_checklists_order_number
  ON public.equipment_checklists (order_number)
  WHERE order_number IS NOT NULL AND btrim(order_number) <> '';

DROP TRIGGER IF EXISTS trg_equipment_checklists_updated_at ON public.equipment_checklists;
CREATE TRIGGER trg_equipment_checklists_updated_at
BEFORE UPDATE ON public.equipment_checklists
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

NOTIFY pgrst, 'reload schema';
