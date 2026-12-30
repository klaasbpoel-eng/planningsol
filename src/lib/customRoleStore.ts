/** Reads and saves own roles and who has them, in the app settings shared by everyone. */
import { api } from "@/lib/api";
import { clearAppSettingsBatchCache, getBatchedAppSetting, setCachedAppSettingValue } from "@/lib/appSettingsBatch";
import {
  CUSTOM_ROLE_ASSIGNMENTS_KEY,
  CUSTOM_ROLES_KEY,
  parseAssignments,
  parseCustomRoles,
  serializeCustomRoles,
  type CustomRole,
  type RoleAssignments,
} from "@/lib/customRoles";

export interface CustomRoleConfig {
  roles: CustomRole[];
  assignments: RoleAssignments;
}

const EMPTY: CustomRoleConfig = { roles: [], assignments: {} };
const CHANGE_EVENT = "custom-roles-changed";
let cached: Promise<CustomRoleConfig> | null = null;

/** Loads once and shares the result, so every menu and page check uses the same answer. */
export function loadCustomRoleConfig(force = false): Promise<CustomRoleConfig> {
  if (!cached || force) {
    cached = Promise.all([
      getBatchedAppSetting(CUSTOM_ROLES_KEY, force),
      getBatchedAppSetting(CUSTOM_ROLE_ASSIGNMENTS_KEY, force),
    ])
      .then(([rolesVal, assignmentsVal]) => ({
        roles: parseCustomRoles(rolesVal),
        assignments: parseAssignments(assignmentsVal),
      }))
      .catch(() => {
        cached = null;
        return EMPTY;
      });
  }
  return cached;
}

export async function saveCustomRoles(roles: CustomRole[]) {
  const serialized = serializeCustomRoles(roles);
  await api.appSettings.upsert(CUSTOM_ROLES_KEY, serialized, "Eigen rollen (gemaakt op de pagina Rollen)");
  setCachedAppSettingValue(CUSTOM_ROLES_KEY, serialized);
  notifyChanged();
}

export async function saveRoleAssignments(assignments: RoleAssignments) {
  const serialized = JSON.stringify(assignments);
  await api.appSettings.upsert(
    CUSTOM_ROLE_ASSIGNMENTS_KEY,
    serialized,
    "Wie welke eigen rol heeft (pagina Rollen)",
  );
  setCachedAppSettingValue(CUSTOM_ROLE_ASSIGNMENTS_KEY, serialized);
  notifyChanged();
}

function notifyChanged() {
  cached = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearCustomRoleConfigCache() {
  cached = null;
  clearAppSettingsBatchCache(CUSTOM_ROLES_KEY);
  clearAppSettingsBatchCache(CUSTOM_ROLE_ASSIGNMENTS_KEY);
}

/** Runs the callback whenever roles or assignments are saved in this browser tab. */
export function onCustomRolesChanged(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, callback);
  return () => window.removeEventListener(CHANGE_EVENT, callback);
}
