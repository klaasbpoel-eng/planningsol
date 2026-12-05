import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { getCachedSessionUser, setCachedSessionUser } from "@/lib/sessionCache";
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
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const initialUser = getCachedSessionUser();
  const [user, setUser] = useState<User | null>(() => initialUser ?? null);
  const [loading, setLoading] = useState<boolean>(() => initialUser === undefined);
  const { role, permissions, loading: permissionsLoading, isAdmin, productionLocation, canViewAllLocations } =
    useUserPermissions(user?.id);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setCachedSessionUser(nextUser);
      setUser(nextUser);
      setLoading(false);
    });

    if (initialUser === undefined) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        const nextUser = session?.user ?? null;
        setCachedSessionUser(nextUser);
        setUser(nextUser);
        setLoading(false);
      });
    }

    return () => subscription.unsubscribe();
  }, [initialUser]);

  if (loading || permissionsLoading) {
    return <BrandedLoader />;
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  return <>{children({ user, role, permissions, isAdmin, productionLocation, canViewAllLocations })}</>;
}
