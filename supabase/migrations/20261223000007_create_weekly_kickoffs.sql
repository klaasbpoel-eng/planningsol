-- =============================================================================
-- WEEKAFTRAP & TOOLBOXREGISTRATIE (ISO 9001 / ISO 45001 / EU GMP - ALCOA+)
-- Legt de wekelijkse weekaftrap per vestiging vast inclusief:
--   - besproken onderwerpen (Veiligheid, Kwaliteit/GMP, Productie, Personeel)
--   - actiepunten met eigenaar, deadline en overname uit vorige week
--   - gegeven toolboxen (optioneel gekoppeld aan public.toolbox_sessions)
--   - aanwezigheid van medewerkers (snapshots zonder harde FK naar profiles)
-- Vastgestelde verslagen (status = 'finalized') zijn onwijzigbaar (ALCOA+).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.weekly_kickoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_code text NOT NULL UNIQUE CHECK (btrim(doc_code) <> ''),
  iso_year integer NOT NULL CHECK (iso_year BETWEEN 2020 AND 2100),
  iso_week integer NOT NULL CHECK (iso_week BETWEEN 1 AND 53),
  meeting_date date NOT NULL DEFAULT CURRENT_DATE,
  start_time time DEFAULT '07:30',
  end_time time DEFAULT '08:00',
  location public.production_location NOT NULL DEFAULT 'sol_emmen',
  meeting_place text DEFAULT 'Kantine',
  chair_profile_id uuid,
  chair_name text NOT NULL CHECK (btrim(chair_name) <> ''),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  document_revision text NOT NULL DEFAULT 'Rev. 1.0',
  topics jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(topics) = 'array'),
  actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(actions) = 'array'),
  toolboxes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(toolboxes) = 'array'),
  attendees jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attendees) = 'array'),
  remarks text,
  next_week_date date,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  finalized_at timestamptz,
  finalized_by uuid,
  finalized_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_weekly_kickoffs_finalized_at
    CHECK (status <> 'finalized' OR (finalized_at IS NOT NULL AND finalized_by IS NOT NULL))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.weekly_kickoffs TO authenticated;
GRANT ALL ON public.weekly_kickoffs TO service_role;

ALTER TABLE public.weekly_kickoffs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read finalized kickoffs or all for supervisors" ON public.weekly_kickoffs;
CREATE POLICY "Read finalized kickoffs or all for supervisors"
ON public.weekly_kickoffs FOR SELECT
TO authenticated
USING (
  status = 'finalized'
  OR public.is_admin()
  OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
);

DROP POLICY IF EXISTS "Admins and supervisors insert weekly_kickoffs" ON public.weekly_kickoffs;
CREATE POLICY "Admins and supervisors insert weekly_kickoffs"
ON public.weekly_kickoffs FOR INSERT
TO authenticated
WITH CHECK (
  created_by = (select auth.uid())
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Admins and supervisors update draft weekly_kickoffs" ON public.weekly_kickoffs;
CREATE POLICY "Admins and supervisors update draft weekly_kickoffs"
ON public.weekly_kickoffs FOR UPDATE
TO authenticated
USING (
  status = 'draft'
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
)
WITH CHECK (
  status IN ('draft', 'finalized')
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Admins and supervisors delete draft weekly_kickoffs" ON public.weekly_kickoffs;
CREATE POLICY "Admins and supervisors delete draft weekly_kickoffs"
ON public.weekly_kickoffs FOR DELETE
TO authenticated
USING (
  status = 'draft'
  AND (
    public.is_admin()
    OR public.has_role((select auth.uid()), 'supervisor'::public.app_role)
  )
);

CREATE INDEX IF NOT EXISTS idx_weekly_kickoffs_loc_year_week
  ON public.weekly_kickoffs (location, iso_year DESC, iso_week DESC);

CREATE INDEX IF NOT EXISTS idx_weekly_kickoffs_meeting_date
  ON public.weekly_kickoffs (meeting_date DESC);

CREATE INDEX IF NOT EXISTS idx_weekly_kickoffs_status
  ON public.weekly_kickoffs (status);

DROP TRIGGER IF EXISTS trg_weekly_kickoffs_updated_at ON public.weekly_kickoffs;
CREATE TRIGGER trg_weekly_kickoffs_updated_at
BEFORE UPDATE ON public.weekly_kickoffs
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
