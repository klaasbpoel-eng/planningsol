-- Harden Supabase Auth & RBAC RLS policies and admin RPC permissions

-- 1. Allow admins to read all user_roles (needed by RolesPage, EmployeeList, UserApprovalManagement)
DROP POLICY IF EXISTS "Admins can view all user roles" ON public.user_roles;
CREATE POLICY "Admins can view all user roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 2. Remove overly permissive profiles SELECT policy that bypassed "Authenticated users can view approved profiles"
DROP POLICY IF EXISTS "Authenticated users can view all profiles" ON public.profiles;

-- 3. Prevent self-approval when an authenticated user inserts their own profile row
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id IS NOT NULL
    AND (select auth.uid()) = user_id
    AND is_approved = false
    AND approved_by IS NULL
    AND approved_at IS NULL
  );

-- 4. Fix bescherm_medewerker_velden trigger function (remove reference to non-existent intended_role column)
CREATE OR REPLACE FUNCTION public.bescherm_medewerker_velden()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- No authenticated user: signup trigger or server-side admin task
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = auth.uid() AND r.role = 'admin'
  ) THEN
    RETURN NEW;
  END IF;
  IF NEW.is_approved IS DISTINCT FROM OLD.is_approved
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.production_location IS DISTINCT FROM OLD.production_location
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Alleen een beheerder mag goedkeuring, locatie of account wijzigen'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- 5. Restrict admin-only SECURITY DEFINER RPCs so PUBLIC / anon cannot invoke them
REVOKE EXECUTE ON FUNCTION public.admin_create_user_account(text, text, text, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_user_account(text, text, text, text, uuid, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.delete_employee_and_auth_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_employee_and_auth_user(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
