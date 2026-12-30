import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { effectivePermissions, resolveCustomRole, type CustomRole } from "@/lib/customRoles";
import { loadCustomRoleConfig, onCustomRolesChanged } from "@/lib/customRoleStore";
import { clearUserProfileMetaCache, fetchUserProfileMeta } from "@/lib/userProfileCache";

export type AppRole = "admin" | "supervisor" | "operator" | "user";
export type ProductionLocation = Database["public"]["Enums"]["production_location"] | null;

export interface RolePermissions {
  // User management
  canManageUsers: boolean;
  canApproveUsers: boolean;
  canAssignRoles: boolean;
  
  // Settings
  canAccessSettings: boolean;
  
  // Time off
  canApproveTimeOff: boolean;
  canManageOwnTimeOff: boolean;

  // Approving leave requests and PGS expansion requests
  canApproveRequests: boolean;
  
  // Production orders
  canViewOrders: boolean;
  canCreateOrders: boolean;
  canEditOrders: boolean;
  canDeleteOrders: boolean;
  
  // Customers
  canManageCustomers: boolean;
  canViewCustomers: boolean;
  
  // Reports & Dashboards
  canViewReports: boolean;
  canViewPGSRegister: boolean;
  canViewKPIDashboard: boolean;
  canViewAdvancedWidgets: boolean;
  
  // Calendar
  canViewCalendar: boolean;
  canViewTeamCalendar: boolean;
}

const ROLE_PERMISSIONS: Record<AppRole, RolePermissions> = {
  admin: {
    canManageUsers: true,
    canApproveUsers: true,
    canAssignRoles: true,
    canAccessSettings: true,
    canApproveTimeOff: true,
    canManageOwnTimeOff: true,
    canApproveRequests: true,
    canViewOrders: true,
    canCreateOrders: true,
    canEditOrders: true,
    canDeleteOrders: true,
    canManageCustomers: true,
    canViewCustomers: true,
    canViewReports: true,
    canViewPGSRegister: true,
    canViewKPIDashboard: true,
    canViewAdvancedWidgets: true,
    canViewCalendar: true,
    canViewTeamCalendar: true,
  },
  supervisor: {
    canManageUsers: false,
    canApproveUsers: false,
    canAssignRoles: false,
    canAccessSettings: false,
    canApproveTimeOff: false,
    canManageOwnTimeOff: true,
    canApproveRequests: false,
    canViewOrders: true,
    canCreateOrders: true,
    canEditOrders: true,
    canDeleteOrders: true,
    canManageCustomers: true,
    canViewCustomers: true,
    canViewReports: true,
    canViewPGSRegister: true,
    canViewKPIDashboard: true,
    canViewAdvancedWidgets: true,
    canViewCalendar: true,
    canViewTeamCalendar: true,
  },
  operator: {
    canManageUsers: false,
    canApproveUsers: false,
    canAssignRoles: false,
    canAccessSettings: false,
    canApproveTimeOff: false,
    canManageOwnTimeOff: true,
    canApproveRequests: false,
    canViewOrders: true,
    canCreateOrders: true,
    canEditOrders: true,
    canDeleteOrders: true,
    // Operators add new customers from the order forms.
    canManageCustomers: true,
    canViewCustomers: true,
    canViewReports: false,
    canViewPGSRegister: false,
    canViewKPIDashboard: false,
    canViewAdvancedWidgets: false,
    canViewCalendar: true,
    canViewTeamCalendar: false,
  },
  user: {
    canManageUsers: false,
    canApproveUsers: false,
    canAssignRoles: false,
    canAccessSettings: false,
    canApproveTimeOff: false,
    canManageOwnTimeOff: true,
    canApproveRequests: false,
    canViewOrders: false,
    canCreateOrders: false,
    canEditOrders: false,
    canDeleteOrders: false,
    canManageCustomers: false,
    canViewCustomers: false,
    canViewReports: false,
    canViewPGSRegister: false,
    canViewKPIDashboard: false,
    canViewAdvancedWidgets: false,
    canViewCalendar: true,
    canViewTeamCalendar: false,
  },
};

interface CachedUserPerms {
  role: AppRole;
  customRole: CustomRole | null;
  permissions: RolePermissions;
  productionLocation: ProductionLocation;
  ts: number;
}

const PERMS_CACHE_TTL_MS = 5 * 60 * 1000;
const userPermsCache = new Map<string, CachedUserPerms>();

export function clearUserPermissionsCache(userId?: string) {
  clearUserProfileMetaCache(userId);
  if (userId) {
    userPermsCache.delete(userId);
  } else {
    userPermsCache.clear();
  }
}

function getValidCachedPerms(userId: string | undefined): CachedUserPerms | null {
  if (!userId || import.meta.env.MODE === "test") return null;
  const hit = userPermsCache.get(userId);
  if (!hit) return null;
  if (Date.now() - hit.ts > PERMS_CACHE_TTL_MS) {
    userPermsCache.delete(userId);
    return null;
  }
  return hit;
}

export function useUserPermissions(userId: string | undefined) {
  const initialCache = getValidCachedPerms(userId);
  const [role, setRole] = useState<AppRole>(() => initialCache?.role ?? "user");
  const [permissions, setPermissions] = useState<RolePermissions>(() => initialCache?.permissions ?? ROLE_PERMISSIONS.user);
  const [productionLocation, setProductionLocation] = useState<ProductionLocation>(() => initialCache?.productionLocation ?? null);
  const [loading, setLoading] = useState<boolean>(() => (userId ? !initialCache : true));
  const [loadedUserId, setLoadedUserId] = useState<string | undefined>(() => (initialCache ? userId : undefined));
  const [customRole, setCustomRole] = useState<CustomRole | null>(() => initialCache?.customRole ?? null);
  const [rolesVersion, setRolesVersion] = useState(0);

  useEffect(() => onCustomRolesChanged(() => {
    userPermsCache.clear();
    setRolesVersion((v) => v + 1);
  }), []);

  useEffect(() => {
    if (!userId) {
      setRole("user");
      setCustomRole(null);
      setPermissions(ROLE_PERMISSIONS.user);
      setProductionLocation(null);
      setLoadedUserId(undefined);
      setLoading(false);
      return;
    }

    const cached = rolesVersion === 0 ? getValidCachedPerms(userId) : null;
    if (cached) {
      setRole(cached.role);
      setCustomRole(cached.customRole);
      setPermissions(cached.permissions);
      setProductionLocation(cached.productionLocation);
      setLoadedUserId(userId);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const fetchRoleAndLocation = async () => {
      try {
        let lastErr: unknown = null;
        let roleData: { role?: string } | null = null;
        let profileData: { production_location?: ProductionLocation } | null = null;
        let config = { roles: [] as CustomRole[], assignments: {} as Record<string, string> };

        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const [roleRes, profileMeta, loadedConfig] = await Promise.all([
              supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
              fetchUserProfileMeta(userId),
              loadCustomRoleConfig(),
            ]);
            if (roleRes.error) throw roleRes.error;
            roleData = roleRes.data;
            profileData = { production_location: profileMeta.productionLocation };
            config = loadedConfig;
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            }
          }
        }

        if (lastErr) throw lastErr;
        if (cancelled) return;

        const userRole = (roleData?.role as AppRole) || "user";
        const ownRole = resolveCustomRole(userId, userRole, config.roles, config.assignments);
        const effPerms = effectivePermissions(ROLE_PERMISSIONS[userRole], ownRole);
        const prodLoc: ProductionLocation =
          userRole === "admin" ? null : (profileData?.production_location || null);

        setRole(userRole);
        setCustomRole(ownRole);
        setPermissions(effPerms);
        setProductionLocation(prodLoc);

        if (import.meta.env.MODE !== "test") {
          userPermsCache.set(userId, {
            role: userRole,
            customRole: ownRole,
            permissions: effPerms,
            productionLocation: prodLoc,
            ts: Date.now(),
          });
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Error fetching role/location:", error);
        setRole("user");
        setCustomRole(null);
        setPermissions(ROLE_PERMISSIONS.user);
        setProductionLocation(null);
      } finally {
        if (!cancelled) {
          setLoadedUserId(userId);
          setLoading(false);
        }
      }
    };

    fetchRoleAndLocation();
    return () => {
      cancelled = true;
    };
  }, [userId, rolesVersion]);

  return { 
    role, 
    customRole,
    permissions, 
    loading: loading || (!!userId && loadedUserId !== userId), 
    isAdmin: role === "admin",
    productionLocation,
    // Helper to check if user can view all locations
    canViewAllLocations: role === "admin" || productionLocation === null,
  };
}

export function getPermissionsForRole(role: AppRole): RolePermissions {
  return ROLE_PERMISSIONS[role];
}

/** Rights of whoever is signed in, for components that do not get them from their page. */
export function useCurrentPermissions() {
  const [userId, setUserId] = useState<string | undefined>();
  useEffect(() => {
    let active = true;
    Promise.resolve(supabase.auth?.getSession?.())
      .then((result) => {
        if (active) setUserId(result?.data?.session?.user?.id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return useUserPermissions(userId);
}
