import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/components/auth/AuthProvider";
import { PendingApproval } from "@/components/auth/PendingApproval";
import { useApprovalStatus } from "@/hooks/useApprovalStatus";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { PageTransition } from "@/components/ui/page-transition";
import type { User } from "@supabase/supabase-js";
import type { AppRole, RolePermissions, ProductionLocation } from "@/hooks/useUserPermissions";

export interface ProtectedRouteChildProps {
  user: User;
  role: AppRole;
  permissions: RolePermissions;
  isAdmin: boolean;
  productionLocation: ProductionLocation;
  canViewAllLocations: boolean;
}

interface ProtectedRouteProps {
  children: (props: ProtectedRouteChildProps) => React.ReactNode;
  /** When set, only users with one of these roles can view the route. */
  allowedRoles?: AppRole[];
  /** Redirect target when an authenticated, approved user lacks an allowed role. */
  unauthorizedRedirect?: string;
  /** Whether the user must be approved by an admin (admins always bypass). Defaults to true. */
  requireApproval?: boolean;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  unauthorizedRedirect = "/",
  requireApproval = true,
}: ProtectedRouteProps) {
  const location = useLocation();
  const { user, loading, isPasswordRecovery } = useAuth();
  const {
    role,
    permissions,
    loading: permissionsLoading,
    isAdmin,
    productionLocation,
    canViewAllLocations,
  } = useUserPermissions(user?.id);
  const { isApproved, loading: approvalLoading } = useApprovalStatus(
    requireApproval ? user?.id : undefined,
  );

  if (loading || (user && (permissionsLoading || (requireApproval && approvalLoading)))) {
    return <BrandedLoader />;
  }

  if (isPasswordRecovery) {
    return <Navigate to="/reset-password" replace />;
  }

  if (!user) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (requireApproval && !isApproved && !isAdmin) {
    return (
      <PageTransition>
        <PendingApproval />
      </PageTransition>
    );
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return <Navigate to={unauthorizedRedirect} replace />;
  }

  return (
    <>
      {children({
        user,
        role,
        permissions,
        isAdmin,
        productionLocation,
        canViewAllLocations,
      })}
    </>
  );
}
