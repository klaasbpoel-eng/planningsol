import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/integrations/external-supabase/client";
import type { AppRole } from "@/hooks/useUserPermissions";
import { loadCustomRoleConfig, saveRoleAssignments } from "./customRoleStore";
import { planAssignment } from "./customRoles";
import {
  accountErrorMessage,
  createEmployeeAccount,
  validateNewAccount,
  type AccountDb,
  type CreatedAccount,
  type NewAccountInput,
  type SignUpResult,
} from "./employeeAccounts";

let signUpClient: SupabaseClient | null = null;

/** A separate login client that keeps nothing, so the admin stays signed in as themselves (fallback only). */
function getSignUpClient() {
  signUpClient ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sol-account-aanmaken" },
  });
  return signUpClient;
}

async function signUp(email: string, password: string, fullName: string): Promise<SignUpResult> {
  const { data, error } = await getSignUpClient().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin, data: { full_name: fullName } },
  });
  if (error) return { userId: null, isNew: false, hasSession: false, error: error.message };
  const identities = data.user?.identities;
  if (data.session) await getSignUpClient().auth.signOut({ scope: "local" }).catch(() => {});
  return {
    userId: data.user?.id ?? null,
    isNew: !!data.user && (identities === undefined || identities.length > 0),
    hasSession: !!data.session,
    error: null,
  };
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

const db: AccountDb = {
  async findProfileByUserId(userId) {
    const { data, error } = await supabase.from("profiles").select("id").eq("user_id", userId).maybeSingle();
    check(error);
    return data;
  },
  async findUnlinkedProfileByEmail(email) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .is("user_id", null)
      .ilike("email", escapeLike(email))
      .order("created_at", { ascending: true })
      .limit(1);
    check(error);
    return data?.[0] ?? null;
  },
  async linkProfile(profileId, values) {
    const { error } = await supabase.from("profiles").update(values as any).eq("id", profileId);
    check(error);
  },
  async insertProfile(values) {
    const { error } = await supabase.from("profiles").insert(values as any);
    check(error);
  },
  async deleteProfile(profileId) {
    const { error } = await supabase.from("profiles").delete().eq("id", profileId);
    check(error);
  },
  async getRoleRow(userId) {
    const { data, error } = await supabase.from("user_roles").select("id").eq("user_id", userId).maybeSingle();
    check(error);
    return data;
  },
  async updateRole(userId, role: AppRole) {
    const { error } = await supabase.from("user_roles").update({ role: role as any }).eq("user_id", userId);
    check(error);
  },
  async insertRole(userId, role: AppRole) {
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role: role as any });
    check(error);
  },
  async deleteRole(userId) {
    const { error } = await supabase.from("user_roles").delete().eq("user_id", userId);
    check(error);
  },
};

async function currentProfileId() {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return null;
  const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", userId).maybeSingle();
  return profile?.id ?? null;
}

async function applyCustomRoleIfNeeded(userId: string, customRoleId?: string | null) {
  if (!customRoleId) return;
  const config = await loadCustomRoleConfig(true);
  const plan = planAssignment(`custom:${customRoleId}`, userId, config.roles, config.assignments);
  if (plan) {
    await saveRoleAssignments(plan.assignments);
  }
}

/**
 * Creates a pre-confirmed, immediately active user account via the SECURITY DEFINER RPC `admin_create_user_account`
 * (falling back to client-side `signUp` only if the RPC is unavailable).
 */
export async function createAccountForEmployee(input: NewAccountInput): Promise<CreatedAccount> {
  const problem = validateNewAccount(input);
  if (problem) throw new Error(problem);

  const rpcFn = (supabase as any).rpc;
  if (typeof rpcFn === "function") {
    const { data, error } = await (supabase as any).rpc("admin_create_user_account", {
      p_email: input.email.trim().toLowerCase(),
      p_password: input.password,
      p_full_name: input.fullName.trim(),
      p_role: input.role,
      p_profile_id: input.profileId ?? null,
      p_production_location: input.productionLocation ?? null,
      p_department: input.department?.trim() || null,
      p_job_title: input.jobTitle?.trim() || null,
    });

    if (!error && data?.user_id) {
      await applyCustomRoleIfNeeded(data.user_id, input.customRoleId);
      return {
        userId: String(data.user_id),
        needsConfirmation: Boolean(data.needs_confirmation),
      };
    }

    if (error) {
      const code = String(error.code || "");
      const msg = String(error.message || "");
      const isMissingRpc =
        code === "PGRST202" ||
        code === "42883" ||
        msg.toLowerCase().includes("could not find the function");
      if (!isMissingRpc) {
        throw new Error(accountErrorMessage(msg));
      }
    }
  }

  const approvedBy = await currentProfileId();
  const created = await createEmployeeAccount(input, { signUp, db, approvedBy });
  await applyCustomRoleIfNeeded(created.userId, input.customRoleId);
  return created;
}

/** Allows an administrator to directly set a new password for an existing user account. */
export async function resetUserPasswordAsAdmin(userId: string, newPassword: string): Promise<void> {
  if (!userId) throw new Error("Gebruikers-ID ontbreekt.");
  if (newPassword.length < 8) {
    throw new Error("Het nieuwe wachtwoord moet minstens 8 tekens hebben.");
  }
  const { error } = await (supabase as any).rpc("admin_reset_user_password", {
    p_user_id: userId,
    p_new_password: newPassword,
  });
  if (error) {
    throw new Error(accountErrorMessage(error.message || "Wachtwoord kon niet opnieuw worden ingesteld."));
  }
}
