/** Stores a person's role choice: the standard role where the database checks it, the own role in the app settings. */
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/hooks/useUserPermissions";
import { planAssignment, type CustomRole, type RoleAssignments } from "@/lib/customRoles";
import { saveRoleAssignments } from "@/lib/customRoleStore";

export async function applyRoleChoice(input: {
  userId: string;
  currentRole: AppRole;
  choice: string;
  roles: CustomRole[];
  assignments: RoleAssignments;
}): Promise<{ baseRole: AppRole; assignments: RoleAssignments } | null> {
  const plan = planAssignment(input.choice, input.userId, input.roles, input.assignments);
  if (!plan) return null;
  if (plan.baseRole !== input.currentRole) {
    const { data: existing, error: readError } = await supabase.from("user_roles").select("id").eq("user_id", input.userId).maybeSingle();
    if (readError) throw readError;
    if (plan.baseRole === "user") {
      if (existing) {
        const { error } = await supabase.from("user_roles").delete().eq("user_id", input.userId);
        if (error) throw error;
      }
    } else if (existing) {
      const { error } = await supabase.from("user_roles").update({ role: plan.baseRole as never }).eq("user_id", input.userId);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("user_roles").insert({ user_id: input.userId, role: plan.baseRole as never });
      if (error) throw error;
    }
  }
  await saveRoleAssignments(plan.assignments);
  return plan;
}
