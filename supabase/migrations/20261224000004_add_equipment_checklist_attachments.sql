-- Private PDF attachments for RE.SOL.053.97.9 equipment checklists (e.g. Ramses_O305 cylinder lists).
-- Append-only on finalized ('afgerond') checklists to preserve ALCOA+ audit integrity while still
-- allowing QC/supervisors/admins to link supporting PDFs afterwards.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'equipment-checklist-attachments',
  'equipment-checklist-attachments',
  false,
  15728640,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE IF NOT EXISTS public.equipment_checklist_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id uuid NOT NULL REFERENCES public.equipment_checklists(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 15728640),
  mime_type text NOT NULL DEFAULT 'application/pdf' CHECK (mime_type = 'application/pdf'),
  uploaded_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_equipment_checklist_attachments_checklist_id
  ON public.equipment_checklist_attachments (checklist_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.equipment_checklist_attachments TO authenticated;
GRANT ALL ON public.equipment_checklist_attachments TO service_role;

ALTER TABLE public.equipment_checklist_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read equipment checklist attachments" ON public.equipment_checklist_attachments;
CREATE POLICY "Read equipment checklist attachments"
ON public.equipment_checklist_attachments FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.equipment_checklists c
    WHERE c.id = checklist_id
      AND (
        c.status = 'afgerond'
        OR c.created_by = (select auth.uid())
        OR public.has_elevated_role((select auth.uid()))
      )
  )
);

DROP POLICY IF EXISTS "Elevated roles insert equipment checklist attachments" ON public.equipment_checklist_attachments;
CREATE POLICY "Elevated roles insert equipment checklist attachments"
ON public.equipment_checklist_attachments FOR INSERT
TO authenticated
WITH CHECK (
  uploaded_by = (select auth.uid())
  AND public.has_elevated_role((select auth.uid()))
  AND EXISTS (
    SELECT 1
    FROM public.equipment_checklists c
    WHERE c.id = checklist_id
  )
);

DROP POLICY IF EXISTS "Delete draft equipment checklist attachments" ON public.equipment_checklist_attachments;
CREATE POLICY "Delete draft equipment checklist attachments"
ON public.equipment_checklist_attachments FOR DELETE
TO authenticated
USING (
  public.has_elevated_role((select auth.uid()))
  AND EXISTS (
    SELECT 1
    FROM public.equipment_checklists c
    WHERE c.id = checklist_id
      AND c.status = 'concept'
  )
);

-- Storage object policies for equipment-checklist-attachments bucket
DROP POLICY IF EXISTS "Read equipment checklist PDFs" ON storage.objects;
CREATE POLICY "Read equipment checklist PDFs"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'equipment-checklist-attachments');

DROP POLICY IF EXISTS "Upload equipment checklist PDFs" ON storage.objects;
CREATE POLICY "Upload equipment checklist PDFs"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'equipment-checklist-attachments'
  AND public.has_elevated_role((select auth.uid()))
);

DROP POLICY IF EXISTS "Delete draft equipment checklist PDFs" ON storage.objects;
CREATE POLICY "Delete draft equipment checklist PDFs"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'equipment-checklist-attachments'
  AND public.has_elevated_role((select auth.uid()))
  AND NOT EXISTS (
    SELECT 1
    FROM public.equipment_checklist_attachments a
    JOIN public.equipment_checklists c ON c.id = a.checklist_id
    WHERE a.storage_path = storage.objects.name
      AND c.status = 'afgerond'
  )
);

NOTIFY pgrst, 'reload schema';
