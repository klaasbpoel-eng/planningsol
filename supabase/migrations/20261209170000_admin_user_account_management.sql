-- Direct admin user account creation & password reset (bypasses public signUp rate-limits and email confirmation delay)

CREATE OR REPLACE FUNCTION public.admin_create_user_account(
  p_email text,
  p_password text,
  p_full_name text,
  p_role text DEFAULT 'user',
  p_profile_id uuid DEFAULT NULL,
  p_production_location text DEFAULT NULL,
  p_department text DEFAULT NULL,
  p_job_title text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_full_name text := btrim(COALESCE(p_full_name, ''));
  v_role text := lower(btrim(COALESCE(p_role, 'user')));
  v_user_id uuid := gen_random_uuid();
  v_admin_profile_id uuid;
  v_target_profile_id uuid;
  v_prod_loc public.production_location := NULL;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Alleen beheerders mogen gebruikersaccounts aanmaken.';
  END IF;

  IF v_full_name = '' THEN
    RAISE EXCEPTION 'Vul een naam in.';
  END IF;

  IF v_email = '' OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Vul een geldig e-mailadres in.';
  END IF;

  IF COALESCE(length(p_password), 0) < 8 THEN
    RAISE EXCEPTION 'Het wachtwoord moet minstens 8 tekens hebben.';
  END IF;

  IF v_role NOT IN ('user', 'operator', 'supervisor', 'admin') THEN
    RAISE EXCEPTION 'Ongeldige standaardrol opgegeven.';
  END IF;

  IF p_production_location IS NOT NULL AND btrim(p_production_location) IN ('sol_emmen', 'sol_tilburg') THEN
    v_prod_loc := btrim(p_production_location)::public.production_location;
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users u
    WHERE lower(u.email) = v_email AND u.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Er bestaat al een account met dit e-mailadres.';
  END IF;

  IF p_profile_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_profile_id AND p.user_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Deze medewerker heeft al een gekoppeld inlogaccount.';
    END IF;
  END IF;

  SELECT id INTO v_admin_profile_id
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;

  -- Create pre-confirmed GoTrue user (all string token columns initialized to '' per GoTrue schema expectation)
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    email_change_token_current,
    reauthentication_token,
    phone_change,
    phone_change_token,
    email_change_confirm_status,
    raw_app_meta_data,
    raw_user_meta_data,
    is_super_admin,
    created_at,
    updated_at,
    is_sso_user,
    is_anonymous
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    0,
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_email,
      'full_name', v_full_name,
      'email_verified', true,
      'phone_verified', false
    ),
    false,
    now(),
    now(),
    false,
    false
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    provider,
    identity_data,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    'email',
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_email,
      'full_name', v_full_name,
      'email_verified', true,
      'phone_verified', false
    ),
    now(),
    now(),
    now()
  );

  -- Reconcile profile record (handle_new_user trigger may have created or linked one automatically)
  IF p_profile_id IS NOT NULL THEN
    DELETE FROM public.profiles
    WHERE user_id = v_user_id AND id <> p_profile_id;

    UPDATE public.profiles
    SET user_id = v_user_id,
        email = v_email,
        full_name = v_full_name,
        is_approved = true,
        approved_at = now(),
        approved_by = v_admin_profile_id,
        production_location = COALESCE(v_prod_loc, production_location),
        department = COALESCE(NULLIF(btrim(p_department), ''), department),
        job_title = COALESCE(NULLIF(btrim(p_job_title), ''), job_title)
    WHERE id = p_profile_id
    RETURNING id INTO v_target_profile_id;
  ELSE
    SELECT id INTO v_target_profile_id
    FROM public.profiles
    WHERE user_id = v_user_id
    LIMIT 1;

    IF v_target_profile_id IS NULL THEN
      SELECT id INTO v_target_profile_id
      FROM public.profiles
      WHERE user_id IS NULL AND lower(email) = v_email
      ORDER BY created_at ASC
      LIMIT 1;
    END IF;

    IF v_target_profile_id IS NOT NULL THEN
      UPDATE public.profiles
      SET user_id = v_user_id,
          email = v_email,
          full_name = v_full_name,
          is_approved = true,
          approved_at = now(),
          approved_by = v_admin_profile_id,
          production_location = COALESCE(v_prod_loc, production_location),
          department = COALESCE(NULLIF(btrim(p_department), ''), department),
          job_title = COALESCE(NULLIF(btrim(p_job_title), ''), job_title)
      WHERE id = v_target_profile_id;
    ELSE
      INSERT INTO public.profiles (
        user_id,
        email,
        full_name,
        is_approved,
        approved_at,
        approved_by,
        production_location,
        department,
        job_title
      ) VALUES (
        v_user_id,
        v_email,
        v_full_name,
        true,
        now(),
        v_admin_profile_id,
        v_prod_loc,
        NULLIF(btrim(p_department), ''),
        NULLIF(btrim(p_job_title), '')
      )
      RETURNING id INTO v_target_profile_id;
    END IF;
  END IF;

  -- Assign standard role in user_roles
  DELETE FROM public.user_roles WHERE user_id = v_user_id;
  IF v_role <> 'user' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_user_id, v_role::public.app_role);
  END IF;

  RETURN jsonb_build_object(
    'user_id', v_user_id,
    'profile_id', v_target_profile_id,
    'email', v_email,
    'needs_confirmation', false
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_create_user_account(text, text, text, text, uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_user_id uuid,
  p_new_password text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Alleen beheerders mogen wachtwoorden opnieuw instellen.';
  END IF;

  IF COALESCE(length(p_new_password), 0) < 8 THEN
    RAISE EXCEPTION 'Het nieuwe wachtwoord moet minstens 8 tekens hebben.';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      updated_at = now()
  WHERE id = p_user_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gebruikersaccount niet gevonden.';
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
